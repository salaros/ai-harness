#!/usr/bin/env node
// scripts/skills.js
// The one place that knows the skill roster: what is installed, how each skill is invoked, which
// agent routes it, where it came from, and how the per-harness links are laid out. Inputs are
// skills-lock.json, the frontmatter of .agents/skills/*/SKILL.md, the Route tables in
// .agents/agents/*.md with .agents/routing.md, and scripts/skill-licences.tsv.
// A module first: readRoster(view) reads all of it in one pass, through a repo-view rather than off
// the disk, and writes nothing; relink(root) and writeNotices(root) are the only two acts here
// that change a file (`update` adds skills-fetch.js's take), and they take a root because a view
// cannot be written to. None of them prints or exits, so check-harness and the hooks call them
// in-process. The command line below is a wrapper.
// Everything here reports; nothing obliges. A project built on this template decides for itself
// which skills it installs and which agent, if any, routes each one.
//   node scripts/skills.js list             every installed skill: name, invocation, agents, source
//   node scripts/skills.js missing          skills in the lock but not on disk, one per line; exit 1 if any
//   node scripts/skills.js vendored <name>  exit 0 when <name> is recorded in skills-lock.json
//   node scripts/skills.js relink           link every installed skill into each <dir>/skills, as a relative symlink
//   node scripts/skills.js install          restore every skill in skills-lock.json with npx skills, then relink
//   node scripts/skills.js update [<source> [<skill>...]]
//                                           take the newest version of every vendored skill, of one upstream's, or of
//                                           the ones named, which vendors a skill the lock does not have yet
//   node scripts/skills.js notices          write THIRD-PARTY-NOTICES.md; --check compares instead of writing
const fs = require("fs");
const path = require("path");
const lib = require("./lib");
const repoView = require("./repo-view");
const chainTable = require("./chain-table");
const repoEdit = require("./repo-edit");
const skillsFetch = require("./skills-fetch");

const SKILLS = ".agents/skills", AGENTS = ".agents/agents", LOCK = "skills-lock.json";
const CATALOG_SKILLS = ".agents/catalog/skills", CATALOG_AGENTS = ".agents/catalog/agents";
const SHARED = ".agents/routing.md", SHARED_REF = "routing.md";
const LICENCES = "scripts/skill-licences.tsv", NOTICES = "THIRD-PARTY-NOTICES.md";

// The keys of YAML frontmatter a harness reads: a plain or quoted scalar, or a `>` / `|` block
// scalar, whose indented lines are the value. Not a YAML parser, and nothing here needs one. null
// when the text does not open with a --- block.
function frontmatter(text) {
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
    if (!m) return null;
    const lines = m[1].split(/\r?\n/), fm = {};
    for (let i = 0; i < lines.length; i++) {
        const k = lines[i].match(/^([\w-]+):\s*(.*)$/);
        if (!k) continue;
        let value = k[2].trim();
        if (/^[>|][-+]?$/.test(value)) {
            const block = [];
            while (i + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i + 1])) block.push(lines[++i].trim());
            value = block.join(" ").trim();
        } else if (/^(".*"|'.*')$/.test(value)) {
            value = value.slice(1, -1);
        }
        fm[k[1]] = value;
    }
    return fm;
}

const named = text => new Set([...text.matchAll(/`([a-z0-9][a-z0-9-]*)`/g)].map(m => m[1]));
const body = text => text.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");

// Every entry under .agents/skills and the catalog, whatever it is: a skill is a folder holding a
// SKILL.md, and anything else -- a link, a folder with no SKILL.md -- is listed too, marked, so the
// invariant that objects to it reads the same pass as everything else. `folder` says which of the
// two it is in, and `target` is where a link points, as readlink spells it.
function readEntries(view) {
    return [SKILLS, CATALOG_SKILLS].flatMap(home => view.exists(home) ? view.list(home).map(name => {
        const folder = `${home}/${name}`;
        const file = `${folder}/SKILL.md`;
        // `dir` follows the link, so a link to a real skill folder is both a link and a folder, and
        // a link to nothing is neither. isFile answers for the file at the end of the path, which is
        // what makes a folder a skill; exists() is true for a folder as well, hence isFile here.
        const dir = view.exists(folder) && !view.isFile(folder);
        const hasSkillMd = view.isFile(file);
        const fm = hasSkillMd ? frontmatter(view.read(file)) : null;
        // The licence signal: a licence file in its own folder, or a licence named in its frontmatter,
        // either of which a copy brings with it and a skill written here has no reason to carry.
        // COPYING is how a GPL work names its file. ADR-0006 has the argument.
        const licence = dir ? (view.list(folder) || []).find(f => /^(licen[cs]e|notice|copying)\b/i.test(f)) : null;
        const carries = licence ? `\`${licence}\`` : (fm && fm.license ? `a \`license: ${fm.license}\` line` : null);
        const target = (view.lstat(folder) || {}).link || null;
        return { name, folder, link: !!target, target, dir, hasSkillMd, frontmatter: fm, carries };
    }) : []);
}

// Every agent definition a repo has, one path per name: the one in .agents/agents when there is
// one, since that is what a harness reads there (a generated link, or the project's own shadowing
// the catalog), and the catalog's otherwise -- an inactive agent, or a view of the index, which holds
// no generated link (ADR-0009). Sorted by name.
function agentFiles(view) {
    const md = dir => view.list(dir).filter(n => n.endsWith(".md"));
    const byName = new Map(md(CATALOG_AGENTS).map(n => [n, `${CATALOG_AGENTS}/${n}`]));
    for (const n of md(AGENTS)) if (view.isFile(`${AGENTS}/${n}`)) byName.set(n, `${AGENTS}/${n}`);
    return [...byName.keys()].sort().map(n => byName.get(n));
}

// .agents/routing.md holds the rows more than one agent routes through, in a section per audience.
// It sits outside AGENTS because .claude/agents is a symlink to that folder and a harness reads every
// file in there as an agent. Each section says which agents read it on a "Read by" line; an agent
// reads a section when its body names the file and quotes the heading, so a row moved there keeps
// exactly the agents it had. An agent is a file whose frontmatter names it; nothing else is one.
function readRouting(view) {
    const shared = view.read(SHARED);
    const sections = shared !== null
        ? body(shared).split(/^## /m).slice(1).map(s => {
            const line = s.match(/^Read by .*$/m);
            return {
                title: s.split(/\r?\n/)[0].trim(),
                readBy: line ? [...line[0].matchAll(/`([a-z-]+)`/g)].map(m => m[1]).sort() : [],
                skills: named(s),
            };
        })
        : [];
    const agents = {};
    for (const file of agentFiles(view)) {
        const text = view.read(file);
        const name = (frontmatter(text) || {}).name;
        if (!name) continue;
        const own = body(text);
        const readsShared = own.includes(SHARED_REF);
        const reads = readsShared ? sections.filter(s => own.includes(s.title)).map(s => s.title) : [];
        const skills = named(own);
        for (const s of sections) if (reads.includes(s.title)) for (const n of s.skills) skills.add(n);
        agents[name] = { skills, readsShared, sections: reads };
    }
    return { sections, agents };
}

// source (or source#prefix) -> the terms that came with it. A row per upstream, not per skill: the
// notice is the same for every skill a repo ships, and 21 rows stay readable where 60 do not.
function readLicences(view) {
    const text = view.read(LICENCES);
    if (text === null) return [];
    return lib.parseTsv(text).map(([key, spdx, holder, url, note]) => ({
        key, spdx, url,
        holder: holder === "-" ? null : holder,
        note: note === "-" ? null : note,
        source: key.split("#")[0],
        prefix: key.includes("#") ? key.split("#")[1] : null,
    }));
}

// The most specific row wins, so one upstream shipping two sets of terms splits by skill name.
const termsFor = (rows, name, source) =>
    rows.find(r => r.prefix && r.source === source && name.startsWith(r.prefix))
    || rows.find(r => !r.prefix && r.source === source)
    || null;

// MIT and Apache-2.0 both ask that the copyright and permission notice travel with copies, and
// vendoring a skill makes a copy. `npx skills` carries only what sits inside the skill folder, so an
// upstream that keeps its licence at the repo root sends none: the notice has to be written here
// instead. Generated rather than hand-kept, so it cannot drift from the lock file. A vendored skill
// no row covers is an orphan, and the notice is not written while there is one.
function noticesFor(skills, rows) {
    const held = new Map(rows.map(r => [r.key, []]));
    const orphans = [];
    for (const s of skills) {
        if (!s.vendored) {
            // A skill the lock does not record is this repository's own work -- unless it carries a
            // licence signal, which is what a hand-copied skill brings with it and a skill written
            // here has no reason to have. `npx skills` writes the lock entry, so only a copy somebody
            // made by hand lands here, and the lock is the one record of provenance (ADR-0006).
            // Saying "written here rather than copied" about that skill would be the
            // notice claiming authorship of work this repository did not write, which is the
            // failure the file exists to prevent.
            if (s.carries) orphans.push(`${s.name} (no ${LOCK} entry, but carries ${s.carries})`);
            continue;
        }
        const terms = termsFor(rows, s.name, s.source);
        if (!terms) { orphans.push(`${s.name} (${s.source})`); continue; }
        held.get(terms.key).push(s.name);
    }
    const used = rows.filter(r => held.get(r.key).length);
    const local = skills.filter(s => !s.vendored && !s.carries).map(s => s.name);
    const out = [
        "# Third-party notices",
        "",
        "The skills under `.agents/catalog/skills/` are vendored copies of work published elsewhere, listed in `skills-lock.json`. MIT and Apache-2.0 both ask that the copyright and permission notice travel with a copy, and `npx skills` carries only what sits inside a skill's own folder, so an upstream keeping its licence at the repo root sends none. This file is that notice.",
        "",
        "Generated by `node scripts/skills.js notices` from `skills-lock.json` and `scripts/skill-licences.tsv`. Edit those, not this.",
        "",
        "| Licence | Upstream | Copyright | Skills |",
        "| --- | --- | --- | --- |",
        ...used.map(r => `| [${r.spdx}](${r.url}) | ${r.source} | ${r.holder || "not stated upstream"} | ${held.get(r.key).sort().map(n => `\`${n}\``).join(", ")} |`),
    ];
    const noted = used.filter(r => r.note);
    if (noted.length) {
        out.push("", "## Notes on individual upstreams", "",
            `${noted.length} of the rows above carry something the table cannot: a restriction that outlives this notice, or where the licence actually lives.`, "");
        for (const r of noted) out.push(`- **${r.source}** (${r.spdx}): ${r.note}`);
    }
    if (local.length) {
        out.push("", "## Written for this repository", "",
            `Under this repository's own licence, written here rather than copied: ${local.sort().map(n => `\`${n}\``).join(", ")}. A skill among them that adapts another's method credits it in its own text.`);
    }
    return { text: out.join("\n") + "\n", orphans };
}

// The roster a repo-view holds, read in one pass. Nothing is written and nothing outside the view is
// read, so a check about a roster shape hands this a map rather than building the folders. Throws
// only when the lock file is there and is not JSON.
//   lock      skills-lock.json's skills, or null when there is no lock file
//   entries   every entry under .agents/skills: { name, link, dir, hasSkillMd, frontmatter }
//   skills    the entries that are skills, as { name, frontmatter, invoke, source, vendored, agents, everywhere }
//   missing   skills the lock records and the disk lacks
//   routing   { sections: [{ title, readBy, skills }], agents: { name: { skills, readsShared, sections } } }
//   notices   { text, orphans, current }: the notice this roster calls for, and whether the file matches
function readRoster(view) {
    const lockText = view.read(LOCK);
    let lock = null;
    if (lockText !== null) {
        try { lock = JSON.parse(lockText).skills || {}; }
        catch (e) { throw new Error(`${LOCK} is not valid JSON: ${e.message}`); }
    }
    const vendored = lock || {};
    const entries = readEntries(view);
    const routing = readRouting(view);
    // AGENTS.md is loaded by every session, agent or not, so a skill it names is reached without any
    // agent routing it: the four that suit any kind of work, and `git-commit`. Reporting those as
    // routed nowhere would bury the case the column is for, a skill nothing at all points at. The
    // same goes for the skills the documentation chain gives its stages: AGENTS.md sends every
    // session to the docs-chain skill, whose table names them.
    const everywhere = named([view.read("AGENTS.md"), view.read(chainTable.fileIn(view))].filter(Boolean).join("\n"));
    // One skill per name: what .agents/skills holds, which is what a harness reads, and the catalog's
    // for a name it lacks. `active` is whether a harness sees it at all (SPEC-0004/D-6).
    const active = new Set(entries.filter(e => (e.hasSkillMd || e.link) && e.folder.startsWith(`${SKILLS}/`)).map(e => e.name));
    const taken = new Set();
    const skills = entries.filter(e => e.hasSkillMd && !taken.has(e.name) && taken.add(e.name)).map(e => {
        const fm = e.frontmatter || {};
        return {
            name: e.name,
            active: active.has(e.name),
            frontmatter: e.frontmatter,
            invoke: fm["disable-model-invocation"] === "true" ? `\`/${e.name}\`` : "by description",
            source: vendored[e.name] ? vendored[e.name].source : "local",
            vendored: !!vendored[e.name],
            carries: e.carries || null,
            agents: Object.keys(routing.agents).filter(a => routing.agents[a].skills.has(e.name)),
            everywhere: everywhere.has(e.name),
        };
    });
    const on = new Set(skills.map(s => s.name));
    const notices = noticesFor(skills, readLicences(view));
    notices.current = view.read(NOTICES) === notices.text;
    return { lock, entries, skills, missing: Object.keys(vendored).filter(n => !on.has(n)), routing, notices };
}

// Writes THIRD-PARTY-NOTICES.md from the roster. Refuses while a vendored skill has no licence row,
// because a notice that leaves one out is the failure the file exists to prevent.
//   { written: true | false, orphans }
function writeNotices(root) {
    const { notices } = readRoster(repoView.worktree(root));
    if (notices.orphans.length) return { written: false, orphans: notices.orphans };
    if (notices.current) return { written: false, orphans: [] };
    fs.writeFileSync(path.join(root, NOTICES), notices.text);
    return { written: true, orphans: [] };
}

// Where a link points, as a repo-relative path, or null when it points outside the repo. Absolute
// is the shape relink exists to correct -- `npx skills` writes junctions on Windows, spelled back
// with a \\?\ prefix, and Git needs relative symlinks -- so both spellings are resolved here and
// the caller compares repo-relative paths with repo-relative paths.
function pointsAt(dir, target, root) {
    const clean = String(target).replace(/^\/\/\?\//, "");
    if (!path.posix.isAbsolute(clean) && !/^[a-zA-Z]:/.test(clean)) return path.posix.normalize(path.posix.join(dir, clean));
    if (!root) return null;
    const rel = path.relative(root, clean.split("/").join(path.sep)).split(path.sep).join("/");
    return rel && !rel.startsWith("..") ? rel : null;
}

// Which per-skill links a repo is missing, which point the wrong way, and which are somebody else's
// business -- decided from one repo-view and written by nobody. `npx skills` creates absolute
// junctions on Windows; Git needs relative symlinks. It also only links what it vendored, so a local
// skill written by hand has no link at all and the harness never sees it. A directory that already
// holds skill links gets one per installed skill, which is what makes a hand-written skill visible
// without anyone remembering to create the link. Directories are discovered rather than listed:
// whichever harnesses this clone wires up, the ones with a skills/ folder are the ones that want
// links. `root` is needed only to read an absolute link target back as a repo-relative path.
//   { entries, kept, whole, copies, dangling, adopted }: repo-edit entries, then the paths each
//   note is about
function relinkPlan(view, root = null) {
    const plan = { entries: [], kept: 0, whole: [], copies: [], dangling: [], adopted: [] };
    const linkTo = (dir, name, replace) => plan.entries.push({
        file: `${dir}/${name}`, link: path.posix.relative(dir, `${SKILLS}/${name}`), replace,
    });
    // Which folders are looked in at all, decided once: whichever agent harnesses this clone wires
    // up, the ones with a skills/ folder are the ones that want links, and a folder that is itself
    // one link to the skills folder already sees everything. Reading through such a link would list
    // the skills themselves, which are directories rather than links, and the loop below would call
    // every one of them a copy and then try to link it into its own folder. .claude is this form;
    // the per-skill path stays for a harness that wants one link each.
    const folders = [];
    for (const top of view.list("")) {
        if (top === ".agents" || top === ".git") continue;
        const dir = `${top}/skills`;
        if (!view.exists(dir)) continue;
        if ((view.lstat(dir) || {}).link) { plan.whole.push(dir); continue; }
        folders.push(dir);
    }

    // Adoption is decided before any link is planned, because a skill moving into the skills folder
    // is a skill every other harness folder then wants a link to -- and one of those folders may
    // already have been walked by the time the move is found. A skill a harness folder has and the
    // skills folder does not is how a repo that vendored its skills the `npx skills` way arrives:
    // real folders under .claude/skills and nothing under .agents/skills, invisible to every other
    // harness in the clone. It moves to the one home they all read. A folder with no SKILL.md is not
    // a skill and is somebody else's business, and the first folder to claim a name is the one that
    // moves: a second copy of it elsewhere stays a copy for the reader to settle.
    const adopting = new Map();
    for (const dir of folders) {
        for (const name of view.list(dir)) {
            const at = `${dir}/${name}`;
            if ((view.lstat(at) || {}).link || view.isFile(at)) continue;
            if (view.exists(`${SKILLS}/${name}`) || adopting.has(name)) continue;
            if (!view.isFile(`${at}/SKILL.md`)) continue;
            adopting.set(name, at);
            plan.entries.push({ file: `${SKILLS}/${name}`, move: at });
            plan.adopted.push(at);
        }
    }

    // The active skills only: a link in a harness folder points through .agents/skills, where an
    // inactive one has nothing to point at (SPEC-0004/D-6).
    const installed = [...readRoster(view).skills.filter(s => s.active).map(s => s.name), ...adopting.keys()];
    for (const dir of folders) {
        const held = new Set(view.list(dir));
        for (const name of held) {
            const at = `${dir}/${name}`;
            const target = (view.lstat(at) || {}).link;
            if (!target) {
                if (view.isFile(at)) continue;                              // a plain file, not a skill
                // Moving out from under this very path, decided above: the link that replaces it is
                // planned by the pass below, after the move.
                if (adopting.get(name) === at) continue;
                // A folder someone copied a skill into rather than linked. Named for the reader to
                // delete: overwriting it would throw away whatever they changed in it.
                if (view.exists(`${SKILLS}/${name}`) || adopting.has(name)) plan.copies.push(at);
                continue;
            }
            const points = pointsAt(dir, target, root);
            if (!points || !points.startsWith(`${SKILLS}/`)) continue;      // points elsewhere: not ours
            // The skill it names is gone: uninstalled, or renamed. Reported, never deleted, because
            // the answer is a `npx skills` command rather than a guess made here.
            if (!view.exists(points)) { plan.dangling.push(at); continue; }
            const want = path.posix.relative(dir, points);
            if (target.split(path.sep).join("/") === want) { plan.kept++; continue; }
            linkTo(dir, path.posix.basename(points), true);
        }
        // Every installed skill this folder has no link for, the ones just adopted included: what
        // makes a hand-written skill visible without anyone remembering to create the link. The
        // folder a skill was adopted out of holds its name and is linked here all the same, because
        // by then the move has taken the folder away.
        for (const name of installed) if (!held.has(name) || adopting.get(name) === `${dir}/${name}`) linkTo(dir, name, false);
    }
    return plan;
}

// The plan above, written through the repo-edit seam. A symlink the platform refuses is a refusal
// reported rather than a throw: Windows needs Developer Mode for one, and a harness missing a link
// still works -- the skill is invisible to that agent harness, which is worth a line and not a
// crashed install.
//   { added, fixed, kept, whole, copies, dangling, adopted, refused }
function relink(root) {
    const plan = relinkPlan(repoView.worktree(root), root);
    const edit = repoEdit.worktreeEdit(root);
    const report = { added: 0, fixed: 0, kept: plan.kept, whole: plan.whole, copies: plan.copies,
        dangling: plan.dangling, adopted: [], refused: [] };
    // A move that was refused takes its links with it, in every harness folder rather than only the
    // one the skill was going to leave: a link is planned for each of them, and pointing any of them
    // at a skill that never arrived makes a link to nothing. At the folder it was leaving it would
    // be worse than that, replacing the project's own work with one. Stalled by the skill's name,
    // which is what the move and all of its links have in common.
    const stalled = new Set();
    for (const e of plan.entries) {
        const name = path.posix.basename(e.file);
        if (e.link !== undefined && stalled.has(name)) continue;
        const [result] = edit.apply([e]);
        if (result && !result.done) {
            report.refused.push(result.why);
            if (e.move !== undefined) stalled.add(name);
            continue;
        }
        if (e.move !== undefined) report.adopted.push(e.move);
        else if (e.replace) report.fixed++;
        else report.added++;
    }
    return report;
}

// Two shapes of orphan, and they are fixed at different ends, so the message names both rather than
// sending a skill with no lock entry off to add a licence row that would never be reached.
const orphanMessage = orphans => `${NOTICES} cannot account for:\n  ${orphans.join("\n  ")}\n` +
    `A skill the lock records needs a row in ${LICENCES}: source, SPDX id, copyright line, licence URL, and any restriction.\n` +
    `A skill carrying a licence with no ${LOCK} entry was copied in by hand: vendor it with npx skills, or remove the licence if it really is this repository's own. The lock is the only record of where a skill came from (ADR-0006).`;

module.exports = { readRoster, relinkPlan, relink, writeNotices, frontmatter, orphanMessage, agentFiles, LOCK, NOTICES, LICENCES };

// ---------------------------------------------------------------- the command line

function printRelink(r) {
    for (const a of r.adopted || []) console.log(`${a} was a skill only that harness could see: moved to ${SKILLS}/ and linked back, so every agent reads it`);
    for (const c of r.copies) console.log(`${c} is a copy, not a link: delete it and re-run to link it`);
    for (const why of r.refused || []) console.log(why);
    for (const d of r.whole) console.log(`${d} is one link to the skills folder: every skill is visible, nothing to link`);
    console.log(`skill links: ${r.added} created, ${r.fixed} rewritten as relative, ${r.kept} already relative`);
    for (const d of r.dangling) console.log(`${d} points at a skill that is not installed: remove the link, or restore the skill`);
}

// Links the active set, in a repo that has profiles. False when apply reported a problem.
function applyProfile(root) {
    const profiles = path.join(root, "scripts", "profiles.js");
    if (!fs.existsSync(profiles) || !fs.existsSync(path.join(root, "scripts", "profiles.tsv"))) return true;
    const applied = lib.node([profiles, "apply"], { cwd: root });
    if (applied.output) console.log(applied.output);
    return applied.status === 0;
}

// Each command returns its exit code, or a promise of it.
const commands = {
    list(root) {
        for (const r of readRoster(repoView.worktree(root)).skills) {
            const where = r.agents.join(",") || (r.everywhere ? "AGENTS.md" : "-");
            console.log(`${r.name}\t${r.invoke.replace(/`/g, "")}\t${where}\t${r.source}`);
        }
        return 0;
    },
    missing(root) {
        const gone = readRoster(repoView.worktree(root)).missing;
        if (gone.length) console.log(gone.join("\n"));
        return gone.length ? 1 : 0;
    },
    vendored(root, name) {
        if (!name) { console.error("usage: skills.js vendored <name>"); return 2; }
        return (readRoster(repoView.worktree(root)).lock || {})[name] ? 0 : 1;
    },
    relink(root) { printRelink(relink(root)); return 0; },
    notices(root, ...args) {
        if (!args.includes("--check")) {
            const r = writeNotices(root);
            if (r.orphans.length) { console.error(orphanMessage(r.orphans)); return 1; }
            console.log(`${NOTICES}: ${r.written ? "written" : "already current"}`);
            return 0;
        }
        const { notices } = readRoster(repoView.worktree(root));
        if (notices.orphans.length) { console.error(orphanMessage(notices.orphans)); return 1; }
        if (notices.current) { console.log(`${NOTICES}: current`); return 0; }
        console.error(!fs.existsSync(path.join(root, NOTICES))
            ? `${NOTICES} is missing. Write it: node scripts/skills.js notices`
            : `${NOTICES} is out of date with ${LOCK} and ${LICENCES}. Rewrite it: node scripts/skills.js notices`);
        return 1;
    },
    install(root) {
        // Skills are committed, so a normal clone never needs this; run it when .agents/skills is
        // missing or damaged, or after a merge that changed the lock (the post-merge Git hook does).
        if (!fs.existsSync(path.join(root, LOCK))) { console.error(`${LOCK} not found in ${root}`); return 1; }
        const r = lib.shell(`npx --yes ${skillsFetch.CLI} experimental_install`, { cwd: root, stdio: "inherit" });
        if (r.status !== 0) return r.status === null ? 1 : r.status;
        // npx skills restores every locked skill into .agents/skills, the inactive ones included; the
        // profile collects them into the catalog and links back only the active set (SPEC-0004/D-7).
        // Before relink, which links the harness folders to what the profile leaves there.
        if (!applyProfile(root)) return 1;
        printRelink(relink(root));
        console.log(`Skills restored from ${LOCK}.`);
        return 0;
    },
    // Nothing in the checkout changes until every upstream has answered. A skill its upstream no
    // longer has is reported and kept: whether to drop or replace it is a person's call.
    async update(root, source, ...names) {
        if (!fs.existsSync(path.join(root, LOCK))) { console.error(`${LOCK} not found in ${root}`); return 1; }
        const { lock, skills } = readRoster(repoView.worktree(root));
        const { wanted, errors } = skillsFetch.plan(lock, { source, names, local: skills.filter(s => !s.vendored).map(s => s.name) });
        if (errors.length) { console.error(errors.join("\n")); return 2; }
        const scratch = skillsFetch.scratchDir();
        try {
            const fetched = await skillsFetch.fetchAll(wanted, scratch, f => console.log(`${f.failed ? "not fetched" : "fetched"}: ${f.source}`));
            const failed = fetched.filter(f => f.failed);
            for (const f of failed) console.error(`${f.source} could not be fetched, so nothing was changed:\n${f.failed}`);
            if (failed.length) return 1;
            const { updated, added, missing } = skillsFetch.take(root, fetched);
            console.log(`updated: ${updated.join(", ") || "none"}`);
            if (added.length) console.log(`added: ${added.join(", ")}. Each needs a row in scripts/profiles.tsv`);
            for (const m of missing) console.error(`${m.name}: ${m.source} offers no valid copy of it${lock[m.name] ? ", so the copy here was kept" : ""}`);
            const applied = applyProfile(root);
            printRelink(relink(root));
            const noticed = commands.notices(root);
            return applied && noticed === 0 && !missing.some(m => !lock[m.name]) ? 0 : 1;
        } finally { fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3 }); }
    },
};

if (require.main === module) {
    const [cmd, ...args] = lib.args();
    const help = [cmd, ...args].some(a => a === "-h" || a === "--help");
    if (help || !commands[cmd]) {
        const usage = `usage: node scripts/skills.js <${Object.keys(commands).join("|")}>\n       node scripts/skills.js update [<source> [<skill>...]]`;
        if (help) console.log(usage); else console.error(usage);
        process.exit(help ? 0 : 2);
    }
    Promise.resolve(commands[cmd](lib.root(), ...args)).then(code => process.exit(code), e => { console.error(e); process.exit(1); });
}

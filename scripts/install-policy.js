// scripts/install-policy.js
// What an install does with one path the upstream ships: the policies scripts/harness-files.tsv
// names, each decided here and nowhere else. scripts/update-harness.js walks the paths, reads what a
// decision needs and applies what it answers; this module reads nothing and writes nothing.
//   const policy = require("./install-policy");
//   const { policy: name, asked } = policy.policyFor(rows, file, wants);
//   const { outcome, bucket, write, silent } = policy.decide(name, facts, reads);
//   const entries = policy.decideRoster(name, roster, reads);
// `facts` is what the caller already knows about the path; `reads` holds the things a decision may
// need and costs something to find out, called only when the decision gets that far:
//   facts  exists     the target has something at the path
//          theirs     the upstream's content at the head: LF text, or a Buffer
//          hasBase    the receipt names a commit the upstream still has
//          adopt      --adopt was given
//          asked      the path is an optional part, and the run asked for it
//   reads  held()           the target's copy, read the way `theirs` is (text or bytes)
//          base()           the upstream's content at the receipt's commit, or null
//          shippedBefore()  an earlier run laid this path down, so its absence is a deletion
//          recoverBase(ours) the upstream version nearest the target's copy, or null
//          merge(base, ours, theirs)  a three-way merge: { text, conflicts, failed }
// The answer: `outcome` is the word the run prints, `bucket` the summary list the path joins (null
// for a path nothing happened to), `write` the content to write when there is any, `silent`
// when the path is counted in the summary but never printed as a line, and `notice` a sentence the
// run prints before its summary, for a result someone has to finish by hand.
//
// One policy is decided for a folder rather than for a path: skills, where the unit a project
// installs is the skill and one line of output stands for its several hundred files. decideRoster
// takes every path the manifest gave that policy, each as the upstream's listing holds it
// ({ file, link, exec }), and answers in plan entries, because a folder's answer is several paths
// whose reporting differs between them. Its `reads` are the same kinds of thing by another shape,
// one path at a time:
//   reads  exists(file)   the target has something at the path
//          theirs(file)   the upstream's content at the head: LF text, a Buffer, or null
//          held(file)     the target's copy as bytes, or null when it has none
const lib = require("./lib");
const chainTable = require("./chain-table");
const entry = require("./plan-entry");

// ---------------------------------------------------------------- the manifest

// First match wins, so the table's order is its precedence. A row ending in / covers everything under it.
// `optional:<flag>` is seeded only when the run asked for it, and is otherwise not installed at all:
// the docs site is the case, useful to some projects and dead weight in the rest.
// `wants` answers whether the run asked for an optional part, so the table's meaning does not depend
// on the process's own argv and a test can ask what a repo would get either way.
const rowFor = (rows, file) => rows.find(r => r.path.endsWith("/") ? file.startsWith(r.path) : file === r.path);
function policyFor(rows, file, wants) {
    const row = rowFor(rows, file);
    if (!row) return { policy: "merge", asked: false };     // anything the upstream ships and nobody classified is harness
    if (!row.policy.startsWith("optional:")) return { policy: row.policy, asked: false };
    const asked = wants(row.policy.slice("optional:".length));
    return { policy: asked ? "seed" : "template", asked };
}

// ---------------------------------------------------------------- merging a file the target has

// This script's own conflict label, on a line of its own, so prose about conflict markers is not
// mistaken for one.
const MARKED = /^<{7} yours\r?$/m;

// A file with no lines to merge: it is the upstream's copy or it is the project's, and the base
// decides which. A logo the project replaced stays replaced.
function decideBinary({ held, theirs, hasBase, adopt }, { base }) {
    if (lib.sameContent(held, theirs)) return { outcome: "unchanged", bucket: null };
    const was = hasBase ? base() : null;
    if (adopt || lib.sameContent(held, was)) return { outcome: adopt ? "adopted" : "written", bucket: "written", write: theirs };
    return { outcome: hasBase ? "yours, binary" : "yours, no base", bucket: "kept" };
}

// A text file. `raw` is what is on disk, in whatever line endings it has; `theirs` is the upstream's,
// always LF. The comparison and the merge happen in LF and the result is written back in the endings
// the file already had, so a Windows checkout does not read as edited from top to bottom.
function decideText({ policy, raw, theirs, hasBase, adopt }, { base, recoverBase, merge }) {
    const crlf = lib.isCrlf(raw);
    const ours = lib.toLf(raw);
    const keep = { outcome: hasBase ? "yours, new here" : "yours, no base", bucket: "kept" };

    if (ours === theirs) return { outcome: "unchanged", bucket: null };
    // Before the base logic, not inside it: a repo that needs adopting usually has a receipt
    // already, written by the install that kept the stale files in the first place.
    if (adopt) return { outcome: "adopted", bucket: "written", write: lib.asFound(theirs, crlf) };
    // Markers an earlier run wrote and nobody resolved. Left to the merge, the marked-up file is now
    // its own nearest base, so the merge takes it whole, the run says "unchanged" and a half-merged
    // harness passes as settled. Named instead, and the run exits 1 until someone resolves it or
    // --adopt above throws it away.
    if (MARKED.test(ours)) return { outcome: "STILL OPEN", bucket: "conflicted" };

    // Claude Code's settings are merged by key on every run, base or none: see mergeSettings.
    if (policy === "settings") return decideSettings(ours, theirs, crlf);

    // A reconcile file is one the harness cannot work around: AGENTS.md is the map every agent
    // reads, and docs/README.md says what the chain puts where.
    // Keeping a stale one leaves a repo that looks installed and behaves like the version it came
    // from, so these are merged even when the receipt is missing. Nothing in the upstream's history
    // matching means this copy was written by hand, for a project that had agent instructions before
    // it had the harness: see appendProject.
    let from = hasBase ? base() : null;
    if (from === null && policy === "reconcile") from = recoverBase(ours);
    // A union table merges by row whether or not there is a base, and even an untouched copy goes
    // through that merge: it may hold a row the upstream dropped and the project still needs.
    if (from === null && policy === "union") from = "";
    if (from === null) {
        const own = WITHOUT_BASE[policy];
        const done = own ? own(ours, theirs) : null;
        if (!done) return keep;
        return { ...done, write: lib.asFound(done.write, crlf) };
    }

    if (ours === from && policy !== "union") return { outcome: "written", bucket: "written", write: lib.asFound(theirs, crlf) };
    const merged = merge(from, ours, theirs);
    if (merged.failed) return { outcome: "yours, merge failed", bucket: "kept" };
    const result = lib.asFound(merged.text, crlf);
    if (merged.conflicts) return { outcome: "CONFLICT", bucket: "conflicted", write: result };
    // A file that keeps a local edit merges cleanly on every later run and comes out the same every
    // time. Reported as merged each run it reads as churn, and the reader goes looking for a change
    // nobody made, so what the run did is decided by the result, not the route.
    if (result === raw) return { outcome: "unchanged", bucket: null };
    return { outcome: "merged", bucket: "merged", write: result };
}

// A union table, merged row by row rather than line by line: a row is keyed by its first
// tab-separated column, and the table is a set of them, so there is nothing to conflict over.
// The upstream's comments and order come first. Each of its rows is the project's where only the
// project changed it, or where both did, and the upstream's otherwise; a row the project deleted
// stays deleted. Every row of the project's the upstream lacks follows, whether the project added it
// or the upstream dropped it: the licence of a skill the upstream stopped shipping is still needed
// here, because the skills merge keeps the skill. All three texts are LF; `base` is null without a
// receipt, and then the project's copy of a row wins.
function mergeRows(base, ours, theirs) {
    const rows = text => new Map((text || "").split("\n").filter(l => l.trim() && !l.startsWith("#")).map(l => [l.split("\t")[0], l]));
    const was = rows(base), mine = rows(ours), up = rows(theirs);
    const out = [];
    for (const line of theirs.split("\n")) {
        const key = line.split("\t")[0];
        if (!line.trim() || line.startsWith("#") || !up.has(key)) { out.push(line); continue; }
        const o = mine.get(key), b = was.get(key);
        if (o === undefined) { if (b === undefined) out.push(line); continue; }
        out.push(o === b ? line : o);
    }
    const extra = [...mine].filter(([key]) => !up.has(key)).map(([, line]) => line);
    if (!extra.length) return out.join("\n");
    while (out.length && out[out.length - 1] === "") out.pop();
    return [...out, ...extra, ""].join("\n");
}
const unionMerge = (from, ours, up) => ({ text: mergeRows(from, ours, up), conflicts: false, failed: false });

// ---------------------------------------------------------------- a file that has no base

// What a policy does with a text file the target already has and no upstream version to merge it
// against: a first install into a project that set up its own agent files, ignore list or MCP
// servers before it took the harness. Plain merge keeps the file whole, the project's work being
// the one thing an install must not lose; these policies also bring in the part of the upstream's
// copy the harness cannot work without. Each answers { outcome, bucket, write, notice? } in LF, or
// null to keep the file as it is. A later run has the receipt, so each runs once per file.
const WITHOUT_BASE = {
    reconcile: appendProject,
    ignore: appendPatterns,
    keyed: (ours, theirs) => {
        const merged = mergeJson(ours, theirs, (o, t) => mergeKeys(o, t, 2));
        return merged && { outcome: "merged by key", bucket: "merged", write: merged };
    },
};

// The upstream's copy, then the project's under a heading of its own. A whole-file conflict was the
// earlier answer, and it left the one file every agent reads full of markers, with the run exiting 1
// on a first install. The harness's text is what the rest of the harness assumes; the project's is
// what nobody else knows. Both stay, and the notice asks someone to fold the second into the first.
// The project's headings move down under the new one, so its title does not compete with the file's.
const PROJECT_HEADING = "## This project";
function appendProject(ours, theirs) {
    const note = "<!-- ai-harness: this project's own copy of this file, kept from before the harness was installed. Fold what still applies into the sections above, then delete this section. -->";
    return {
        outcome: "yours appended", bucket: "merged",
        write: [theirs.trimEnd(), "", note, PROJECT_HEADING, "", demoteHeadings(ours).trim(), ""].join("\n"),
        notice: `the harness's copy was written with the project's own appended under "${PROJECT_HEADING}": fold what still applies into it`,
    };
}

// Moves every Markdown heading outside a code fence down, so the shallowest lands one level below
// PROJECT_HEADING. Six stays six: Markdown has nothing deeper.
function demoteHeadings(text) {
    const lines = text.split("\n");
    let fence = false;
    const level = lines.map(line => {
        if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return 0; }
        const m = !fence && /^(#{1,6})\s/.exec(line);
        return m ? m[1].length : 0;
    });
    const top = Math.min(...level.filter(Boolean));
    if (!Number.isFinite(top) || top >= 3) return text;
    return lines.map((line, i) => level[i] ? "#".repeat(Math.min(6, level[i] + 3 - top)) + line.slice(level[i]) : line).join("\n");
}

// The chain table moved from AGENTS.md to the docs-chain skill. A project's edits to it would conflict
// in AGENTS.md over text the upstream no longer has, and be lost to the table every script now reads.
// So the project's table is merged into the skill, and AGENTS.md goes into its own merge with the table
// taken out of both the project's copy and the base, where no conflict over the prose beside it can
// bring the old table back.
//   ours, base   the project's AGENTS.md and the upstream version it came from, LF
//   theirs       the docs-chain skill at the head, LF
//   merge        the three-way merge `reads` carries
// Returns null when there is no table to move, and otherwise { ours, base, table, notice }: the two
// texts AGENTS.md is merged from, the decision for the skill's file in the shape decide() gives (null
// when the project never edited its table, and the upstream's copy is simply written), and a notice.
function moveChainTable({ ours, base, theirs }, merge) {
    const texts = [ours, base, theirs];
    if (texts.some(text => typeof text !== "string")) return null;
    let blocks = texts.map(text => chainTable.block(text));
    if (blocks.some(b => !b)) return null;
    // Markers an earlier run left end the table where they stand, and every row after them would read
    // as one the project deleted. AGENTS.md is reported as still open; the table waits for a person.
    if (MARKED.test(ours)) return {
        ours, base, table: null,
        notice: `${chainTable.FILE}: the chain table lives here now, and yours in AGENTS.md was not merged in because that file still has conflict markers. Settle them, copy any row you had changed into this file, and delete the table in AGENTS.md`,
    };
    // A line of arrows one side moved or respelled is not in its block, and would read as deleted.
    if (blocks.some(b => !b.arrows)) blocks = texts.map(text => chainTable.block(text, false));
    const [mine, was, next] = blocks;
    const out = { ours: chainTable.swap(ours, mine, ""), base: chainTable.swap(base, was, ""), table: null };
    if (mine.text === was.text) return out;
    const merged = merge(was.text, mine.text, next.text);
    if (merged.failed) return null;
    const write = chainTable.swap(theirs, next, merged.text);
    const notice = `${chainTable.FILE}: your edits to the chain table in AGENTS.md were merged in here, where the table lives now`;
    return merged.conflicts
        ? { ...out, table: { outcome: "CONFLICT", bucket: "conflicted", write }, notice: `${notice}; settle the conflict markers in it` }
        : { ...out, table: { outcome: "table moved here", bucket: "merged", write }, notice };
}

// CLAUDE.md is how Claude Code reaches AGENTS.md, so its import line is not something to merge: it is
// there or the harness is unreachable, whatever else the file says. The line is added on top of
// whatever the rest of the decision left, which covers both ways it goes missing: a project that
// wrote its own CLAUDE.md before it had the harness, and one that has a receipt but dropped the line
// since. Adding it to a file left full of conflict markers helps nobody, so that one is passed
// through; the run is already exiting 1 over it.
const IMPORT = "@AGENTS.md";
function ensureImport(done, raw, crlf) {
    if (done.bucket === "conflicted") return done;
    const text = lib.toLf(done.write === undefined ? raw : done.write);
    if (text.split("\n").some(l => l.trim() === IMPORT)) return done;
    return { outcome: "import added", bucket: "merged", write: lib.asFound(`${IMPORT}\n\n${text}`, crlf) };
}

// A .gitignore is a set of patterns, so the upstream's that this one lacks go at the end, under a
// comment saying where they came from; nothing of the project's moves. A pattern the project
// negates is its decision, and stays unlisted.
function appendPatterns(ours, theirs) {
    const have = new Set(ours.split("\n").map(l => l.trim()));
    const missing = [...new Set(theirs.split("\n").map(l => l.trim()))]
        .filter(l => l && !l.startsWith("#") && !have.has(l) && !have.has("!" + l));
    if (!missing.length) return null;
    const note = "# Added by the ai-harness install: the harness's patterns this file did not have.";
    return { outcome: "patterns appended", bucket: "merged", write: [ours.trimEnd(), "", note, ...missing, ""].join("\n") };
}

// ---------------------------------------------------------------- JSON merged by key

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The project's value wins at every key both have; a key only the upstream has is added. Objects are
// merged down to `depth` levels, below which the project's value is taken whole: an MCP server the
// project configured is its own, not a blend of two. Arrays are a union, the project's order first.
function mergeKeys(ours, theirs, depth = Infinity) {
    if (depth > 0 && isObject(ours) && isObject(theirs)) {
        const out = { ...ours };
        for (const [k, v] of Object.entries(theirs)) out[k] = k in ours ? mergeKeys(ours[k], v, depth - 1) : v;
        return out;
    }
    if (Array.isArray(ours) && Array.isArray(theirs)) return [...ours, ...theirs.filter(t => !ours.some(o => same(o, t)))];
    return ours;
}

// Both texts parsed and merged; null when either is not JSON or the merge adds nothing. The result is
// the upstream's own text when it comes out equal to it, so the upstream's layout survives.
function mergeJson(ours, theirs, merge) {
    let o, t;
    try { o = JSON.parse(ours); t = JSON.parse(theirs); } catch { return null; }
    const merged = merge(o, t);
    if (same(merged, o)) return null;
    return same(merged, t) ? theirs : JSON.stringify(merged, null, 2) + "\n";
}

// .claude/settings.json holds the harness's hook launchers beside whatever the project set up: its
// permissions, its own hooks, its environment. A line merge of that JSON either keeps a stale
// launcher or conflicts over a brace, so it is merged by key on every run, receipt or none. Every
// hook whose command runs a script in .agents/hooks/ is the harness's, and is replaced by the
// upstream's current set; every other key and hook is the project's and stays.
const HARNESS_HOOK = /\.agents\/hooks\//;
function mergeSettings(ours, theirs) {
    const merged = mergeKeys(ours, theirs);
    const hooks = {};
    for (const [event, groups] of Object.entries(isObject(ours.hooks) ? ours.hooks : {})) {
        if (!Array.isArray(groups)) { hooks[event] = groups; continue; }
        hooks[event] = groups.map(g => isObject(g) && Array.isArray(g.hooks)
            ? { ...g, hooks: g.hooks.filter(h => !(isObject(h) && typeof h.command === "string" && HARNESS_HOOK.test(h.command))) }
            : g).filter(g => !isObject(g) || !Array.isArray(g.hooks) || g.hooks.length);
    }
    for (const [event, groups] of Object.entries(isObject(theirs.hooks) ? theirs.hooks : {}))
        hooks[event] = [...(Array.isArray(hooks[event]) ? hooks[event] : []), ...groups];
    for (const event of Object.keys(hooks)) if (Array.isArray(hooks[event]) && !hooks[event].length) delete hooks[event];
    if (Object.keys(hooks).length || "hooks" in ours) merged.hooks = hooks;
    return merged;
}

// A project's settings that are not JSON are left for someone to read; the upstream's always are.
function decideSettings(ours, theirs, crlf) {
    try { JSON.parse(ours); } catch { return { outcome: "yours, not JSON", bucket: "kept" }; }
    const merged = mergeJson(ours, theirs, mergeSettings);
    if (merged === null) return { outcome: "unchanged", bucket: null };
    return { outcome: "merged by key", bucket: "merged", write: lib.asFound(merged, crlf) };
}

// ---------------------------------------------------------------- the merging policies

// merge, reconcile, union, import, ignore, keyed and settings: a file the target lacks is written,
// and one it has is merged.
function merging(policy) {
    return (facts, reads) => {
        if (!facts.exists) return { outcome: "written", bucket: "written", write: facts.theirs };
        const held = reads.held();
        if (Buffer.isBuffer(facts.theirs)) return decideBinary({ ...facts, held }, reads);
        // A union table has no lines to conflict over, and no base means the project's rows win.
        const done = decideText({ ...facts, policy, raw: held }, policy === "union" ? { ...reads, merge: unionMerge } : reads);
        return policy === "import" ? ensureImport(done, held, lib.isCrlf(held)) : done;
    };
}

// ---------------------------------------------------------------- laying a file down once

// What the project deleted stays deleted. Seed files and skeletons both go down once and are never
// touched again, so a missing one is either new to this run or one the project removed, and
// shippedBefore() tells the two apart: for a seed file, the receipt's commit shipped it; for a
// skeleton, the receipt lists it.
// TODO: an existing seed file joins the "kept" summary list and an existing skeleton joins none;
// the two differ only because they grew apart, and unifying them changes what a run reports.
function layDown(existing) {
    return ({ exists, theirs, asked }, { shippedBefore }) => {
        if (exists) return existing;
        // An optional part is the exception: its flag is the project asking for it now, whatever an
        // earlier run left out.
        if (!asked && shippedBefore()) return { outcome: "deleted here", bucket: null };
        return { outcome: "created", bucket: "seeded", write: theirs };
    };
}

// ---------------------------------------------------------------- the policies

// Every summary list a path can join, named where the policies that answer with them are written.
// The summary used to keep its own copy, so a policy answering with a name that copy did not have
// threw at the push rather than being reported. UNFINISHED is the ones that leave work for the
// reader, which is what makes a run exit 1.
const BUCKETS = ["written", "merged", "removed", "conflicted", "seeded", "kept", "skipped", "template", "unreadable"];
const UNFINISHED = ["conflicted", "unreadable"];

const POLICIES = {
    merge: merging("merge"),
    reconcile: merging("reconcile"),
    union: merging("union"),
    import: merging("import"),
    ignore: merging("ignore"),
    keyed: merging("keyed"),
    settings: merging("settings"),
    seed: layDown({ outcome: "yours", bucket: "kept" }),
    skeleton: layDown({ outcome: "yours", bucket: null }),
    // Reported only when the target actually has it: "left alone, yours" about a file the repo does
    // not have names something that was never there.
    skip: ({ exists }) => exists ? { outcome: "yours", bucket: "skipped" } : { outcome: "absent", bucket: null },
    // Not installed anywhere, and named in one line of the summary instead: sixty-five lines saying
    // nothing happened bury the thirty-eight saying something did.
    template: () => ({ outcome: "template", bucket: "template", silent: true }),
};

// ---------------------------------------------------------------- deciding a whole folder

// The catalog first: where the upstream keeps its skills from SPEC-0004 on, and the folder that
// held them before it, which an upstream mid-move still ships some from.
const SKILL_FOLDERS = [".agents/catalog/skills/", ".agents/skills/"];
const SKILLS_LOCK = "skills-lock.json";

// Skills merge by name, not by content: the upstream's are added and updated, and a skill the
// project vendored itself is never removed. skills-lock.json is the union, the project's entry
// winning where both name the same skill, so a project that pinned a different source keeps it.
function skills(roster, reads) {
    const theirLock = JSON.parse(reads.theirs(SKILLS_LOCK) || '{"skills":{}}');
    const ourBytes = reads.held(SKILLS_LOCK);
    const ourLock = ourBytes === null ? { skills: {} } : JSON.parse(ourBytes.toString("utf8"));
    ourLock.skills = ourLock.skills || {};
    const mine = new Set(Object.keys(ourLock.skills));

    const out = [];
    // One line per skill, not per file. Outcome is decided across the whole folder: a skill counts as
    // changed the moment any file in it did, and only an untouched folder reads "unchanged".
    const outcomes = new Map();
    const seen = name => outcomes.get(name) || outcomes.set(name, { added: 0, updated: 0, files: 0 }).get(name);
    for (const { file, link, exec } of roster) {
        // A skill link is relink's to make, once the directory it lives in exists: relink knows which
        // skills this project actually has, where the upstream only knows its own.
        if (link) { out.push(entry.folder(file, entry.quiet())); continue; }
        const folder = SKILL_FOLDERS.find(f => file.startsWith(f));
        if (!folder) continue;
        const name = file.slice(folder.length).split("/")[0];
        const tally = seen(`${folder}${name}`);
        tally.files++;
        const exists = reads.exists(file);
        // A script the skill runs keeps its executable bit whoever owns the content, as a hook does.
        if (exec && exists) out.push(entry.marked(file, entry.quiet()));
        // A skill the project installed under a name the upstream also uses stays the project's.
        if (mine.has(name) && !theirLock.skills[name]) { tally.yours = true; continue; }
        const theirs = reads.theirs(file);
        if (theirs === null) continue;
        // A vendored file the project has not touched still differs byte-for-byte on Windows, where
        // Git checked it out with CRLF. Compared raw, every skill would report as updated every run.
        const held = exists ? reads.held(file) : null;
        let write;
        if (Buffer.isBuffer(theirs)) {
            if (lib.sameContent(held, theirs)) continue;
            write = theirs;
        } else {
            const ours = held === null ? null : held.toString("utf8");
            if (ours !== null && lib.toLf(ours) === theirs) continue;
            write = lib.asFound(theirs, ours !== null && lib.isCrlf(ours));
        }
        if (exists) tally.updated++; else tally.added++;
        out.push(entry.written(file, write, entry.quiet(exists ? "merged" : "written"), { exec: exec && !exists }));
    }
    for (const [skill, t] of [...outcomes].sort()) {
        const what = t.yours ? "yours" : t.added ? "added" : t.updated ? "updated" : "unchanged";
        out.push(entry.noted(`${skill}  (${t.files} file(s))`, entry.shown("skills", "100644", what)));
    }
    for (const [name, pinned] of Object.entries(theirLock.skills)) {
        if (!ourLock.skills[name]) ourLock.skills[name] = pinned;
    }
    // A skill the upstream dropped and the run removed takes its entry with it (update-harness.js).
    for (const name of reads.dropped || []) delete ourLock.skills[name];
    out.push(entry.written(SKILLS_LOCK, JSON.stringify(ourLock, null, 2) + "\n", entry.quiet()));
    return out;
}

const ROSTER_POLICIES = { skills };

function decide(policy, facts, reads = {}) {
    if (ROSTER_POLICIES[policy]) throw new Error(`install-policy: "${policy}" is decided for a whole folder, so ask decideRoster for its roster`);
    const rule = POLICIES[policy];
    if (!rule) throw new Error(`install-policy: no policy named "${policy}"`);
    return rule(facts, reads);
}

// `roster` is every path the manifest gave this policy, as the upstream's listing holds it.
function decideRoster(policy, roster, reads = {}) {
    const rule = ROSTER_POLICIES[policy];
    if (!rule) throw new Error(`install-policy: no policy named "${policy}" is decided for a whole folder`);
    return rule(roster, reads);
}

module.exports = { policyFor, decide, decideRoster, moveChainTable, BUCKETS, UNFINISHED };

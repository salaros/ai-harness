#!/usr/bin/env node
// scripts/check-harness.js
// Proves the harness in a repo still works: the harness invariants, facts about the harness files
// that must hold whatever the project around them does. Every skill visible to the agent, the skill
// links committed as links, every SKILL.md readable, the routing sections and the agents naming them
// in agreement, every Git hook executable and still a two-line wrapper, each hook launcher in
// .claude/settings.json the text this file writes, the hook table in .agents/README.md naming every
// hook that launcher table wires, every vendored skill attributed and on disk, the
// chain table in the docs-chain skill readable and AGENTS.md without a second one,
// one reader for the stacks table, the acceptance workflow
// proving every runner that table names, and the docs portal reading the chain model rather than
// walking docs/ itself, the harness scripts CommonJS whatever the project's package.json declares,
// CLAUDE.md importing AGENTS.md, and no steering file sending its reader to CONTEXT.md for terms
// that live in GLOSSARY.md. Each one fails silently otherwise: nothing else in the harness exits
// non-zero when a skill quietly vanishes from an agent's view.
// It travels with the harness, so a project can run it after changing any of those files, and
// check-edit.js does whenever one of PATHS is edited. The installer runs the upstream's copy against
// the target it has just written, and the upstream's suite runs the same functions against itself.
// check(repo) is the decision: nothing printed, nothing exited, and nothing read but the repo-view
// it is handed, so the repo being checked need not be the one this file sits in and need not be a
// directory at all -- a case about a shape hands it the files that shape is made of.
// Usage:
//   node scripts/check-harness.js                 check this repo
//   node scripts/check-harness.js --root=../other check another one
//   node scripts/check-harness.js --list          one line per invariant: its name, its line here, the paths it reads
// --list is for a reader with one failure or one file in hand: it says which invariant to read and
// where, rather than having the whole file read in slices to find it. The paths come from running
// each invariant alone through a view that records what it asks for, so the list is never stale.
const fs = require("fs");
const path = require("path");
const lib = require("./lib");
const docsCheck = require("./docs-check");
const { HOOKS } = require("./githook");
const skills = require("./skills");
const stacks = require("./stacks");
const repoView = require("./repo-view");
const chainTable = require("./chain-table");

// What the invariants below read, as the path a harness reports for an edit: an exact file, or a
// prefix ending in / for everything under it. check-edit.js runs this script for an edit to any of
// them, so an invariant reading a new file adds it here and the trigger widens with it. The suite
// records what the invariants read and fails on a path missing here: see
// theEditTriggerCoversEveryPathTheInvariantsRead in .agents/hooks/tests/tables/harness.js.
const PATHS = [
    ".agents/skills/", ".claude/skills", ".claude/skills/", ".agents/agents/", ".agents/catalog/", ".agents/routing.md", ".githooks/",
    "skills-lock.json", "scripts/", "THIRD-PARTY-NOTICES.md", "AGENTS.md",
    ".claude/settings.json", "tools/docs-site/", ".agents/hooks/", "CLAUDE.md",
    ".agents/README.md", "CODING_STANDARDS.md", "docs/README.md", "docs/agents/", ".github/workflows/",
];
const reads = file => PATHS.some(p => p.endsWith("/") ? file.startsWith(p) : file === p);

// Every invariant reads one repo-view (scripts/repo-view.js) and nothing besides, so a case about a
// shape hands it the files that shape is made of rather than building a directory of them. A string
// is taken as the root of a working tree, because this is the one interface here that crosses a
// version boundary: the installer runs these invariants from the upstream checkout against a target,
// and the copy of update-harness.js doing the running is the target's, which may predate this file.
const viewOf = repo => typeof repo === "string" ? repoView.worktree(repo) : repo;

// The skill roster is scripts/skills.js's: the entries under .agents/skills, the lock, the routing
// and the licence notice, read in one pass. check() reads it once and hands the same read to every
// invariant; an invariant called on its own reads its own.
const once = read => { let r; return () => r || (r = read()); };
const rosterOf = repo => once(() => skills.readRoster(repo));

// What a commit would record under `dir`, with the rows laid out for a failure message. null when
// nothing records them, which for a working tree means it is not a git checkout.
function recorded(repo, dir) {
    const rows = repo.recorded([dir]);
    return rows && { rows, output: rows.map(r => `${r.mode} ${r.file}`).join("\n") };
}

// A harness installed by scripts/update-harness.js has its files on disk and nothing in the index
// until the project makes its first commit. Both mode checks below assert what the index records, so
// that state is nothing to assert rather than a failure: saying the hooks are not executable when
// they have simply never been committed sends the reader looking for a bug that is not there.
const uncommitted = (repo, dir, git) => !git.rows.length && repo.exists(dir);

// Git skips a hook that is not executable, and says nothing about it. On Windows core.fileMode is
// normally false, so chmod is a no-op and a hook added there is recorded 100644: it runs for its
// author and silently never runs on Linux or macOS. Only `git update-index --chmod=+x <file>` fixes
// the mode Git records, so the mode in the index is what this asserts. Only the hooks githook.js
// runs are asserted: .githooks/ may hold a project's own files beside them, such as Husky.Net's
// task-runner.json, which Git never executes.
function gitHooksAreExecutable(t, repo) {
    const git = recorded(repo, ".githooks");
    if (!git) { t.skip(".githooks mode check: not a git checkout"); return; }
    if (uncommitted(repo, ".githooks", git)) { t.skip(".githooks mode check: present on disk, not committed yet"); return; }
    t.ok(git.rows.length > 0, "git tracks files under .githooks/", git.output);
    const notExecutable = git.rows.filter(r => HOOKS[path.posix.basename(r.file)] && !r.exec).map(r => r.file);
    t.ok(!notExecutable.length,
        "every .githooks/ hook is committed executable (git update-index --chmod=+x <file>)",
        notExecutable.join(", "));
}

// A Git hook is a wrapper and nothing else: find the repo, hand over to scripts/githook.js. Every
// decision it used to make -- reading the index, computing the merge diff, working out whether Git
// had run it at all, chaining checks with `||` -- sat in a file no test could reach, and one of those
// decisions was wrong for as long as nobody could test it. The shape is the invariant, so it is
// asserted rather than trusted: strip the shebang and the comments, and two lines are left.
// Only the hooks githook.js handles are the harness's. A hook a project wrote itself is its own
// business, and an update leaves it alone for the same reason.
function noGitHookDecidesAnything(t, repo) {
    if (!repo.exists(".githooks")) { t.skip("git hook shape: no .githooks folder"); return; }
    const hooks = repo.list(".githooks").filter(name => HOOKS[name]);
    t.ok(hooks.length > 0, "there are harness hooks in .githooks/");
    for (const name of hooks) {
        const body = (repo.read(`.githooks/${name}`) || "")
            .split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#"));
        const want = [
            "root=$(git rev-parse --show-toplevel) || exit 1",
            `exec node "$root/scripts/githook.js" ${name} "$@"`,
        ];
        t.ok(body.length === want.length && body.every((l, i) => l === want[i]),
            `.githooks/${name} decides nothing; it calls githook.js ${name}`, body.join("\n"));
    }
}

// The events the harness hooks into, and the script each one launches. A matcher of null is an
// entry that runs on every tool call. Claude Code reads this table's file; so do Copilot's CLI and
// VS Code extension, which is why the launcher below names no harness-specific variable.
const CLAUDE_HOOKS = [
    { event: "SessionStart", matcher: null, script: "session-start.js" },
    { event: "PreToolUse", matcher: "Bash", script: "guard-command.js" },
    { event: "PreToolUse", matcher: "Edit|Write|MultiEdit", script: "chain-skill.js" },
    { event: "PostToolUse", matcher: "Edit|Write|MultiEdit", script: "check-edit.js" },
];

// The one command text that launches a hook, written once here rather than four times in a settings
// file nobody re-reads. node asks git for the root instead of reading $CLAUDE_PROJECT_DIR, because
// Copilot reads the same file without setting that variable and denies a tool whose pre-tool hook
// errors. The trailing `; exit $LASTEXITCODE` is for PowerShell, which reports a native exit 2 as 1:
// bash exits with the last status when the variable is empty, and cmd.exe hands the two words to
// `node -e`, which ignores them. .agents/README.md explains the same thing to a person.
const launcher = script =>
    `node -e "require(require('child_process').execFileSync('git',['rev-parse','--show-toplevel'],`
    + `{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim()+'/.agents/hooks/${script}')"`
    + "; exit $LASTEXITCODE";

// Nothing reads .claude/settings.json back after an update merges it, and a hook that stopped being
// wired fails the way every harness failure does: in silence, with the session simply not checking
// anything any more. So the file is held to the table above -- each of our four scripts launched
// once, on its event, behind its matcher, by the launcher text every shell runs. Only those four
// entries are ours; a hook or a permission the project added is its own business and is not read.
function claudeHookLaunchersAreWired(t, repo) {
    const file = ".claude/settings.json";
    if (!repo.isFile(file)) { t.skip("hook launcher check: no .claude/settings.json"); return; }
    let hooks;
    try { hooks = JSON.parse(repo.read(file)).hooks; }
    catch (e) { t.ok(false, ".claude/settings.json is readable JSON", e.message); return; }
    for (const { event, matcher, script } of CLAUDE_HOOKS) {
        const groups = (hooks && hooks[event]) || [];
        const ours = groups.flatMap(g => (g.hooks || [])
            .filter(h => typeof h.command === "string" && h.command.includes(`/${script}`))
            .map(h => ({ matcher: g.matcher === undefined ? null : g.matcher, command: h.command })));
        t.ok(ours.length === 1, `.claude/settings.json launches ${script} on ${event}, once`, `${ours.length} entries`);
        if (ours.length !== 1) continue;
        t.ok(ours[0].matcher === matcher,
            `the ${event} entry for ${script} matches ${matcher || "every tool"}`, `matcher ${JSON.stringify(ours[0].matcher)}`);
        t.ok(ours[0].command === launcher(script),
            `the ${event} command for ${script} is the launcher every shell runs`, ours[0].command);
    }
}

// The hook table in .agents/README.md is where a person learns what runs on which event, and it was
// held to nothing: the launcher table above gained a fourth script and the prose beside the table
// kept counting three until somebody read it. So the table is held to the wiring both ways: every
// script CLAUDE_HOOKS launches has a row, and every row names a script that is on disk. A row a
// project added for a hook of its own passes on the second rule alone, since .agents/ merges rather
// than overwrites. The table is the rows under "## Agent hooks" whose first cell is one file name in
// backticks; the heading is part of the shape, so a README that lost it fails rather than skips.
function hookTableNamesEveryHook(t, repo) {
    const file = ".agents/README.md";
    if (!repo.isFile(file)) { t.skip("hook table: no .agents/README.md"); return; }
    const lines = repo.read(file).split(/\r?\n/);
    const start = lines.findIndex(l => /^## Agent hooks\s*$/.test(l));
    t.ok(start >= 0, `${file} keeps the hook table under a "## Agent hooks" heading`, "no such heading");
    if (start < 0) return;
    let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
    if (end < 0) end = lines.length;
    const rows = lines.slice(start + 1, end).map(l => (l.match(/^\| `([^`\s|/]+)` \|/) || [])[1]).filter(Boolean);
    const undocumented = CLAUDE_HOOKS.map(h => h.script).filter(script => !rows.includes(script));
    t.ok(!undocumented.length, `${file}'s hook table has a row for every hook the harness wires`, undocumented.join(", "));
    const stale = rows.filter(script => !repo.isFile(`.agents/hooks/${script}`));
    t.ok(!stale.length, `${file}'s hook table names only scripts that exist in .agents/hooks/`, stale.join(", "));
}

// .claude/skills is one symlink to .agents/skills, so a skill has one copy on disk. A harness that
// wants a link per skill gets .claude/skills/<name> instead, and both shapes are mode 120000.
// `npx skills add` recreates per-skill links absolute, and `node scripts/skills.js relink` rewrites
// them relative -- but a skill staged before the relink goes into the index as the directory it was
// at the time, one 100644 blob per file. That commits a second copy of the skill that no longer
// tracks the first, and leaves the worktree permanently dirty against it. Mode 120000 is the
// symlink, so the mode in the index is what this asserts.
function claudeSkillLinksAreSymlinks(t, repo) {
    const git = recorded(repo, ".claude/skills");
    if (!git) { t.skip(".claude/skills mode check: not a git checkout"); return; }
    if (uncommitted(repo, ".claude/skills", git)) { t.skip(".claude/skills mode check: present on disk, not committed yet"); return; }
    t.ok(git.rows.length > 0, "git tracks entries under .claude/skills/", git.output);
    const notLinks = git.rows.filter(r => !r.link).map(r => r.file);
    t.ok(!notLinks.length,
        "every .claude/skills/ entry is committed as a symlink (node scripts/skills.js relink, then stage)",
        notLinks.slice(0, 10).join(", "));
}

// A harness surfaces the skills it can see, so a skill with no link is a skill that does not exist
// as far as the agent is concerned. One link to the whole folder shows every skill, a local one
// written by hand included, and the only thing left to check is where it points. A folder of
// per-skill links shows what someone linked and nothing else -- `npx skills` links what it
// vendored -- so there the count is the check. Reading a name through the whole-folder link would
// compare .agents/skills with itself and pass whatever the state.
function everyInstalledSkillIsLinked(t, repo, roster = rosterOf(repo)) {
    const links = ".claude/skills";
    if (!repo.exists(".agents/skills") || !repo.exists(links)) { t.skip("skill link check: no skills directories"); return; }
    const installed = roster().skills.filter(s => s.active).map(s => s.name);
    t.ok(installed.length > 0, "skills are installed under .agents/skills/");
    const whole = (repo.lstat(links) || {}).link;
    if (whole) {
        // Relative to .claude/ as Git records it, or absolute where `npx skills` wrote it. Read as
        // the path it is rather than resolved against a root, since a view has none to resolve with.
        const target = whole.split("\\").join("/").replace(/\/+$/, "");
        const points = /^(?:[a-zA-Z]:)?\//.test(target) ? target : path.posix.normalize(`.claude/${target}`);
        t.ok(points === ".agents/skills" || points.endsWith("/.agents/skills"),
            "the .claude/skills link points at .agents/skills", whole);
        return;
    }
    const unlinked = installed.filter(n => !repo.exists(`${links}/${n}`));
    t.ok(!unlinked.length,
        "every installed skill has a .claude/skills/ link (node scripts/skills.js relink)",
        unlinked.slice(0, 10).join(", "));
}

// .claude/skills resolves to .agents/skills, so anything a tool writes into the first lands in the
// second. `npx skills` links what it vendors into every harness folder it finds, and a link it puts
// there would appear beside the skills as a sibling pointing at one of them: counted twice by the
// roster and vendored as neither. The one link that belongs here is the profile's (SPEC-0004/D-8):
// a skill's own name, pointing at its catalog folder, relative or as an absolute junction, and never
// committed, since a clone that cannot make links checks a committed one out as a text file.
function skillsFolderHoldsSkillsNotLinks(t, repo, roster = rosterOf(repo)) {
    if (!repo.exists(".agents/skills")) { t.skip("skills folder check: no skills directory"); return; }
    const intoCatalog = e => {
        const to = e.target.split("\\").join("/").replace(/\/+$/, "");
        return to === `../catalog/skills/${e.name}` || to.endsWith(`/.agents/catalog/skills/${e.name}`);
    };
    const stray = roster().entries.filter(e => e.link && (!e.folder.startsWith(".agents/skills/") || !intoCatalog(e))).map(e => e.folder);
    t.ok(!stray.length, "every link under .agents/skills/ is the profile's, into the catalog skill of its name",
        stray.slice(0, 10).join(", "));
    const committed = (repo.recorded([".agents/skills", ".agents/catalog/skills"]) || []).filter(r => r.link).map(r => r.file);
    t.ok(!committed.length, "no skill link is committed: scripts/profiles.js apply makes them on each clone",
        committed.slice(0, 10).join(", "));
}

// A harness finds a skill by the frontmatter of its SKILL.md, and one it cannot read is dropped
// without a word: no error in the session, just a skill the agent never sees. The rules are the
// Agent Skills specification's (https://agentskills.io/specification): `name` is 1-64 lowercase
// letters, digits and single hyphens, and matches the folder; `description` is 1-1024 characters,
// because it is all an agent matches a task against. A folder with no SKILL.md is caught here too,
// since everything else that lists skills filters it out. Vendored skills are held to the same
// rules, because a broken one is just as invisible; the fix goes upstream.
const SKILL_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function everySkillHasValidFrontmatter(t, repo, roster = rosterOf(repo)) {
    if (!repo.exists(".agents/skills")) { t.skip("skill frontmatter check: no skills directory"); return; }
    const problems = [];
    // A link is skillsFolderHoldsSkillsNotLinks's to report, and a stray file is nobody's skill.
    for (const { name, link, dir, hasSkillMd, frontmatter: fm } of roster().entries) {
        if (link || !dir) continue;
        if (!hasSkillMd) { problems.push(`${name}: no SKILL.md`); continue; }
        if (!fm) { problems.push(`${name}: SKILL.md does not start with --- frontmatter`); continue; }
        if (!fm.name) problems.push(`${name}: no name`);
        else if (fm.name !== name) problems.push(`${name}: name is '${fm.name}', not the folder name`);
        else if (name.length > 64 || !SKILL_NAME.test(name)) problems.push(`${name}: name must be at most 64 lowercase letters, digits and single hyphens`);
        if (!fm.description) problems.push(`${name}: no description`);
        else if (fm.description.length > 1024) problems.push(`${name}: description is ${fm.description.length} characters, over 1024`);
    }
    t.ok(!problems.length, "every skill under .agents/skills/ and the catalog has a SKILL.md with a valid name and description", problems.join("\n"));
}

// The lock file and .agents/skills must agree. This is breakage, not bookkeeping: a skill recorded
// in the lock but absent from disk means a damaged or partial checkout, and `skills.js install`
// fixes it. Nothing here requires a project to route, document or tabulate the skills it installs.
function noSkillIsMissingFromDisk(t, repo, roster = rosterOf(repo)) {
    const { missing } = roster();
    t.ok(!missing.length, "every skill in skills-lock.json is on disk (node scripts/skills.js install)", missing.join("\n"));
}

// Vendoring a skill copies someone else's work into this repo, and MIT and Apache-2.0 both ask that
// the copyright and permission notice travel with the copy. `npx skills` carries only what sits
// inside the skill folder, so an upstream keeping its licence at the repo root sends nothing, and
// the notice has to be written here. Nothing about adding a skill prompts anyone to do that, which
// is what this check is for: THIRD-PARTY-NOTICES.md is generated, so a new upstream with no row in
// scripts/skill-licences.tsv fails rather than shipping unattributed.
function vendoredSkillsAreAttributed(t, repo, roster = rosterOf(repo)) {
    const { lock, notices } = roster();
    // A repo with no lock vendored nothing through `npx skills`, but it may still hold a skill
    // somebody copied in by hand, which is the one the notice used to claim as this repo's own
    // work. That skill is an orphan with no lock to record it, so the skip waits on the orphans
    // rather than on the lock, and this gate says so in the same words the command does.
    if (!lock && !notices.orphans.length) { t.skip("licence notice check: no skills-lock.json and no skill carrying a licence"); return; }
    const why = notices.orphans.length
        ? skills.orphanMessage(notices.orphans)
        : !notices.current
            ? `${skills.NOTICES} is ${repo.isFile(skills.NOTICES) ? "out of date with " + skills.LOCK + " and " + skills.LICENCES : "missing"}`
            : "";
    t.ok(!why, "THIRD-PARTY-NOTICES.md covers every vendored skill (node scripts/skills.js notices)", why);
}

// .agents/routing.md holds the rows more than one agent routes through, in a section per audience:
// each section names its agents, each agent names its sections, and the two must agree. Either half
// is a silent failure otherwise. A section nobody names is dead rows; an agent naming a section that
// does not exist routes nothing, and neither shows up as a broken link or a bad exit code anywhere
// else. The roster credits a moved row to the agents that read its section, so this also pins what
// `scripts/skills.js list` reports.
// The file lives above .agents/agents/ on purpose: .claude/agents is a symlink to that folder, and a
// harness reads everything in there as an agent definition.
function agentRoutingSectionsAgreeOnTheirAudience(t, repo, roster = rosterOf(repo)) {
    const shared = "routing.md";
    if (!repo.isFile(`.agents/${shared}`) || !skills.agentFiles(repo).length) {
        t.skip("routing section check: no routing.md"); return;
    }
    const { sections, agents } = roster().routing;
    const readers = Object.keys(agents).filter(n => agents[n].readsShared);
    t.ok(sections.length > 0 && readers.length > 0,
        `${shared} has sections and agents point at it`, `${sections.length} section(s), ${readers.length} agent(s)`);
    for (const { title, readBy: stated } of sections) {
        const actual = readers.filter(n => agents[n].sections.includes(title)).sort();
        t.ok(stated.length > 0, `"${title}" says which agents read it, on a "Read by" line`);
        t.ok(stated.join(",") === actual.join(","),
            `"${title}" is read by exactly the agents it names`,
            `names ${stated.join(", ") || "(none)"}; named by ${actual.join(", ") || "(none)"}`);
    }
}

// A routing row sends a task to the skills in its last column, and a name there with no skill behind
// it routes the task nowhere: the agent looks for the skill, finds nothing and improvises. That is how
// a renamed or dropped skill fails, and nothing else reports it. The column may also hand the work to
// another agent, which is not a skill. Prose around the tables is left alone: it names files and
// commands in the same backticks.
function everyRoutedSkillIsInstalled(t, repo, roster = rosterOf(repo)) {
    const text = repo.read(".agents/routing.md");
    if (text === null) { t.skip("routed skills: no routing.md"); return; }
    const { skills, routing } = roster();
    const known = new Set([...skills.map(s => s.name), ...Object.keys(routing.agents)]);
    const rows = text.split(/\r?\n/).filter(l => /^\|/.test(l) && !/^\|[\s|:-]+\|?$/.test(l));
    const routed = rows.flatMap(l => {
        const cells = l.split("|").slice(1, -1);
        return [...(cells[cells.length - 1] || "").matchAll(/`([a-z0-9][a-z0-9-]*)`/g)].map(m => m[1]);
    });
    const unknown = [...new Set(routed.filter(n => !known.has(n)))];
    t.ok(!unknown.length, "every skill a routing row names is installed",
        `not in .agents/skills or the catalog: ${unknown.join(", ")}`);
}

// SPEC-0004/D-8. scripts/profiles.tsv decides which catalog entries a project loads, and one with no
// row is loaded whatever the facts say: the case a vendored skill is in until someone classifies
// it, which is what this is here to say. A row naming nothing is a renamed or dropped entry, and
// it would quietly select nothing. MCP rows are the MCP files' business and are left out.
function everyCatalogEntryHasAProfileRow(t, repo) {
    const table = repo.read("scripts/profiles.tsv");
    if (table === null || !repo.exists(".agents/catalog")) { t.skip("profile rows: no scripts/profiles.tsv or no catalog"); return; }
    const { rows, errors } = require("./profiles").parse(table);
    t.ok(!errors.length, "scripts/profiles.tsv parses", errors.map(e => `${e.line}: ${e.message}`).join("\n"));
    const names = (dir, ext = "") => repo.list(dir).filter(n => n.endsWith(ext)).map(n => ext ? n.slice(0, -ext.length) : n);
    const has = {
        skill: new Set([...names(".agents/catalog/skills"), ...names(".agents/skills")]),
        agent: new Set([...names(".agents/catalog/agents", ".md"), ...names(".agents/agents", ".md")]),
    };
    const listed = new Set(rows.map(r => `${r.kind} ${r.name}`));
    const unlisted = [...names(".agents/catalog/skills").map(n => `skill ${n}`), ...names(".agents/catalog/agents", ".md").map(n => `agent ${n}`)]
        .filter(k => !listed.has(k));
    t.ok(!unlisted.length, "every skill and agent in .agents/catalog/ has a row in scripts/profiles.tsv (SPEC-0004/D-1)", unlisted.join(", "));
    const dead = rows.filter(r => has[r.kind] && !has[r.kind].has(r.name)).map(r => `${r.kind} ${r.name} (line ${r.line})`);
    t.ok(!dead.length, "every skill and agent row in scripts/profiles.tsv names one this repo has", dead.join(", "));
}

// docs-check reads the stages of the documentation chain out of the table in the docs-chain skill, so
// a table it cannot read turns every document check into a problem about the table. The skill's file
// is merged on every update, and a merge that mangles the table is exactly what a harness invariant is
// for. AGENTS.md held the table before the skill did, and a copy left there is one every session reads
// and no script does.
function chainTableIsReadable(t, repo) {
    const agents = repo.read("AGENTS.md");
    if (agents === null) { t.skip("chain table: no AGENTS.md"); return; }
    const { file, stages, problems } = docsCheck.readChain(repo);
    t.ok(!problems.length && stages.length > 0, `the chain table in ${file} is readable`, problems.join("\n"));
    t.ok(chainTable.headerAt(agents.split(/\r?\n/)) < 0, "AGENTS.md holds no second chain table",
        `the table lives in ${file}: move any edit of yours there and delete the one in AGENTS.md`);
}

// scripts/stacks.tsv has one reader, scripts/stacks.js, and every script that wants a stack asks it
// by name. Two readers taking a row apart by position is how the second came to be written
// `[stack, , needs, , , formats, format]`: correct, unreadable, and wrong the moment a column moved.
// Code only: lib.js names the table in the usage comment at its top, which documents the helper
// rather than reading the table. This file names it too, in the rule below rather than as a reader,
// so it excuses itself by the name it is saved under -- the same name in the target it checks.
function onlyTheStacksReaderNamesTheTable(t, repo) {
    if (!repo.isFile("scripts/stacks.tsv") || !repo.isFile("scripts/stacks.js")) {
        t.skip("stacks table: no table or no reader here"); return;
    }
    const code = file => (repo.read(file) || "").split(/\r?\n/).filter(l => !l.trim().startsWith("//")).join("\n");
    const others = repo.list("scripts")
        .filter(n => n.endsWith(".js") && n !== "stacks.js" && n !== path.basename(__filename))
        .filter(n => code(`scripts/${n}`).includes("stacks.tsv"));
    t.ok(!others.length, "only scripts/stacks.js reads scripts/stacks.tsv itself", others.join(", "));
}

// The acceptance workflow runs one job per row of the stacks table that names a runner, and its
// matrix is written out rather than read from the table, so that the file says which stacks run.
// Written out, it can fall behind: a row that gains a runner nobody added a job for is a runner
// project-init hands out unproved, which is how the .NET wiring stayed unrun for a week. The
// matrix line is read as text, since nothing here parses YAML and the list is one line by
// convention. The upstream's only: the workflow is template and never installed.
const ACCEPTANCE = ".github/workflows/acceptance.yml";
const MATRIX_RE = /^\s*stack:\s*\[([^\]]*)\]/m;
function acceptanceWorkflowProvesEveryRunner(t, repo) {
    if (!repo.isFile("scripts/update-harness.js")) { t.skip("acceptance workflow: the project's own CI"); return; }
    if (!repo.isFile(stacks.FILE)) { t.skip("acceptance workflow: no stacks table"); return; }
    const runners = stacks.parse(repo.read(stacks.FILE)).filter(r => r.runner).map(r => r.stack);
    if (!repo.isFile(ACCEPTANCE)) {
        t.ok(!runners.length, `${ACCEPTANCE} exists, since the stacks table names a runner to prove`, runners.join(", "));
        return;
    }
    const m = repo.read(ACCEPTANCE).match(MATRIX_RE);
    const listed = m ? m[1].split(",").map(s => s.trim()).filter(Boolean) : [];
    const missing = runners.filter(s => !listed.includes(s));
    const extra = listed.filter(s => !runners.includes(s));
    const found = [
        !m && `no "stack: [...]" matrix line`,
        missing.length && `rows naming a runner with no job: ${missing.join(", ")}`,
        extra.length && `jobs for rows naming no runner: ${extra.join(", ")}`,
    ].filter(Boolean).join("\n");
    t.ok(!found, `${ACCEPTANCE} runs one job per stacks row naming a runner, no more and no fewer`, found);
}

// The portal presents the chain model; it does not go looking for documents of its own. A directory
// read in chain.mjs is a second walk of docs/, and a second walk grew a second file-name rule last
// time. tools/docs-site is optional, so a repo that publishes straight to Jira owes nothing here, and
// the rule binds the upstream's portal only: once installed, a project's copy is its own to change.
function theDocsPortalReadsTheChainModel(t, repo) {
    const entry = "tools/docs-site/chain.mjs";
    if (!repo.isFile(entry)) { t.skip("docs portal: the optional portal is not installed"); return; }
    if (!repo.isFile("scripts/update-harness.js")) { t.skip("docs portal: the project's own copy"); return; }
    t.ok(!/readdirSync/.test(repo.read(entry)),
        "the docs portal reads the chain model rather than walking docs/ itself", entry);
}

// The harness scripts are CommonJS, and Node decides a .js file's module type by the nearest
// package.json. A project declaring "type": "module" at its root would otherwise turn every one of
// them into an ES module that dies on its first require(), hooks included, and the session would
// stop checking anything. Each folder carries a package.json of its own that stops the lookup there.
const COMMONJS_DIRS = ["scripts", ".agents/hooks"];
function harnessScriptsRunAsCommonJs(t, repo) {
    for (const dir of COMMONJS_DIRS) {
        if (!repo.exists(dir)) { t.skip(`CommonJS scope: no ${dir} folder`); continue; }
        let type = null;
        try { type = JSON.parse(repo.read(`${dir}/package.json`)).type; } catch { /* absent or unreadable */ }
        t.ok(type === "commonjs", `${dir}/package.json declares "type": "commonjs", so a project's ESM package.json cannot reach the harness scripts`,
            type === null ? "missing or not JSON" : `type is ${JSON.stringify(type)}`);
    }
}

// CLAUDE.md is Claude Code's way in, and AGENTS.md is the harness. A CLAUDE.md of the project's own
// that stopped importing it leaves Claude working with none of the harness's rules, and nothing else
// notices: every other agent reads AGENTS.md directly. The installer adds the import to a CLAUDE.md
// that lacks it; this holds it there afterwards.
function claudeImportsAgents(t, repo) {
    const file = "CLAUDE.md";
    if (!repo.isFile(file)) { t.skip("CLAUDE.md import: no CLAUDE.md"); return; }
    const lines = repo.read(file).split(/\r?\n/).map(l => l.trim());
    t.ok(lines.includes("@AGENTS.md"), "CLAUDE.md imports AGENTS.md on a line of its own, so Claude Code reads the harness", "no @AGENTS.md line");
}

// A repo's terms live in GLOSSARY.md and CONTEXT.md is the signpost beside it (ADR-0007), so a file
// of the harness's own that names CONTEXT.md and never GLOSSARY.md is sending its reader to a file
// with no terms in it. That is how the move went wrong the first time: the fact had been written
// into a dozen files, six skills kept the old one, and every check stayed green. Naming both is not
// proof the sentence is right, only that whoever wrote it knew there were two files.
// The files are the ones an agent is steered by: the maps, the agents, the config docs and the
// skills written here. A vendored skill says what its upstream says, and docs/agents/domain.md is
// where it is overridden. The rule binds the upstream only, as the portal's does: a project that
// has not moved its terms is right to send its readers to CONTEXT.md.
const STEERING = ["AGENTS.md", "CODING_STANDARDS.md", ".agents/README.md", ".agents/routing.md", "docs/README.md"];
function noSteeringFileNamesTheContextAlone(t, repo, roster = rosterOf(repo)) {
    if (!repo.isFile("scripts/update-harness.js")) { t.skip("glossary pointers: the project's own files"); return; }
    const markdown = dir => repo.exists(dir) ? repo.list(dir).filter(n => n.endsWith(".md")).map(n => `${dir}/${n}`) : [];
    const files = [
        ...STEERING,
        ...skills.agentFiles(repo),
        ...markdown("docs/agents"),
        ...roster().skills.filter(s => !s.vendored).map(s => `.agents/skills/${s.name}/SKILL.md`),
    ];
    const alone = files.filter(f => {
        const body = repo.read(f) || "";
        return body.includes("CONTEXT.md") && !body.includes("GLOSSARY.md");
    });
    t.ok(!alone.length,
        "every steering file that names CONTEXT.md names GLOSSARY.md too, where the terms are (docs/agents/domain.md)",
        alone.join(", "));
}

const INVARIANTS = [
    harnessScriptsRunAsCommonJs,
    claudeImportsAgents,
    gitHooksAreExecutable,
    noGitHookDecidesAnything,
    claudeHookLaunchersAreWired,
    hookTableNamesEveryHook,
    claudeSkillLinksAreSymlinks,
    everyInstalledSkillIsLinked,
    skillsFolderHoldsSkillsNotLinks,
    everySkillHasValidFrontmatter,
    noSkillIsMissingFromDisk,
    vendoredSkillsAreAttributed,
    agentRoutingSectionsAgreeOnTheirAudience,
    everyRoutedSkillIsInstalled,
    chainTableIsReadable,
    onlyTheStacksReaderNamesTheTable,
    acceptanceWorkflowProvesEveryRunner,
    theDocsPortalReadsTheChainModel,
    noSteeringFileNamesTheContextAlone,
    everyCatalogEntryHasAProfileRow,
];

// Every invariant against one repo -- a repo-view, or the root of a working tree. A failure carries
// its title and what was found; a skip is an invariant this repo gives nothing to check, counted so
// that "all passed" never hides it.
function check(repo) {
    repo = viewOf(repo);
    const result = { passed: 0, failed: [], skipped: [] };
    const t = {
        ok: (condition, title, detail) => { if (condition) result.passed++; else result.failed.push({ title, detail: detail || "" }); },
        skip: why => result.skipped.push(why),
    };
    const roster = rosterOf(repo);
    for (const invariant of INVARIANTS) {
        // A roster that cannot be read at all -- a lock file that is not JSON -- fails the invariant
        // asking, rather than the whole check.
        try { invariant(t, repo, roster); }
        catch (e) { result.failed.push({ title: `${invariant.name} could not run`, detail: e.message }); }
    }
    const skips = result.skipped.length ? `, ${result.skipped.length} skipped` : "";
    result.summary = `harness invariants: ${result.passed} passed, ${result.failed.length} failed${skips}`;
    return result;
}

// The report a person reads, from what check() returned: one line per failure and skip, then the
// tally. The installer prints the same text.
const format = r => [
    ...r.failed.map(f => `FAIL ${f.title}${f.detail ? "\n" + f.detail.replace(/^/gm, "    ") : ""}`),
    ...r.skipped.map(why => `SKIP ${why}`),
    r.summary,
].join("\n");

// Which invariant reads what: each is run alone against the repo through a view that records every
// path asked of it, with its own roster so the roster's reads land on the invariants that use it,
// and its line in this file is found by its name. The verdicts are dropped; this answers "where do
// I look", not "is it right". The suite probes the same way to hold PATHS to what is read
// (theEditTriggerCoversEveryPathTheInvariantsRead); this is that probe, printed for a person.
function trace(repo) {
    repo = viewOf(repo);
    const source = fs.readFileSync(__filename, "utf8").split(/\r?\n/);
    const quiet = { ok: () => {}, skip: () => {} };
    return INVARIANTS.map(invariant => {
        const asked = new Set();
        const recording = new Proxy(repo, {
            get: (target, how) => typeof target[how] !== "function" ? target[how] : (...args) => {
                const paths = [].concat(args[0] ?? []).filter(p => typeof p === "string");
                for (const p of paths.length ? paths : ["."]) asked.add(path.posix.normalize(p.split("\\").join("/")).replace(/\/+$/, "") || ".");
                return target[how](...args);
            },
        });
        try { invariant(quiet, recording, rosterOf(recording)); } catch { /* a failure is check()'s to report */ }
        // A folder the invariant listed stands for everything it then read under it: the roster walks
        // every skill, and sixty SKILL.md paths say less than `.agents/skills`.
        const reads = [...asked].filter(p => ![...asked].some(q => q !== p && p.startsWith(`${q}/`))).sort();
        return { name: invariant.name, line: source.findIndex(l => l.startsWith(`function ${invariant.name}(`)) + 1, reads };
    });
}

module.exports = { check, format, trace, reads, PATHS, INVARIANTS, CLAUDE_HOOKS, launcher };

if (require.main === module) {
    if (lib.args().includes("--list")) {
        const rows = trace(repoView.worktree(lib.root()));
        const width = Math.max(...rows.map(r => r.name.length));
        for (const r of rows) console.log(`${r.name.padEnd(width)}  scripts/check-harness.js:${r.line}  reads ${r.reads.join(", ") || "nothing"}`);
        process.exit(0);
    }
    const r = check(repoView.worktree(lib.root()));
    console.log(format(r));
    process.exit(r.failed.length ? 1 : 0);
}

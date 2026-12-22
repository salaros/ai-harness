// .agents/hooks/tests/tables/installer.js
// scripts/update-harness.js's decisions, every one of them in process: which arguments it refuses,
// how a conflicted merge is settled, and the whole plan against an upstream and a target held in
// memory. What each policy decides for one path is in install-policy.js beside this file.
const os = require("os");
const lib = require("../../lib");
const scriptsLib = require("../../../../scripts/lib");
const chainTable = require("../../../../scripts/chain-table");
const glossary = require("../../../../scripts/check-glossary");
const projectFacts = require("../../../../scripts/project-facts");
const repoView = require("../../../../scripts/repo-view");
const repoEdit = require("../../../../scripts/repo-edit");
const { installer, INSTALLER } = require("../fixtures");

// The installer writes whenever it runs, so an argument it does not know has to stop it: a --help it
// ignored once installed the harness into the repo it was asked about.
exports.installerRejectsUnknownArguments = function installerRejectsUnknownArguments(t) {
    const harness = installer();
    if (!harness) { t.skip("installer arguments: the installer is the upstream's own, not installed here"); return; }
    const cases = [
        [["--dry-run", "--quiet"], [], "", "known flags pass"],
        [["--ref", "v2", "--target", "../x"], [], "", "a value after --ref or --target is not a flag"],
        [["--astro-docs"], ["astro-docs"], "", "an optional part the manifest names is known"],
        [["--astro-docs"], [], "--astro-docs", "an optional part the manifest does not name is not"],
        [["--dry-rn", "extra"], [], "--dry-rn extra", "a typo and a stray word are both reported"],
    ];
    for (const [args, optional, want, why] of cases) {
        const got = harness.unknownArgs(args, optional).join(" ");
        t.ok(got === want, `unknownArgs: ${why}`, `${args.join(" ")} -> "${got}", expected "${want}"`);
    }
    const early = [
        [["--dry-rn"], "--dry-rn", "a letter off a known flag fails before the clone"],
        [["--Adopt", "extra"], "--Adopt extra", "anything not shaped like a flag fails before the clone"],
        [["--astro-docs", "--ref", "v2"], "", "an optional part is left for the manifest to judge"],
    ];
    for (const [args, want, why] of early) {
        const got = harness.mistypedArgs(args).join(" ");
        t.ok(got === want, `mistypedArgs: ${why}`, `${args.join(" ")} -> "${got}", expected "${want}"`);
    }
    const text = harness.usage();
    t.ok(/Usage:/.test(text) && text.includes("npx @salaros/ai-harness --help") && !text.includes("node scripts/"),
        "usage: read from the header comment, in the npx form", text);
    const run = require("child_process").spawnSync(process.execPath, [INSTALLER, "--help"], { cwd: os.tmpdir(), encoding: "utf8" });
    t.ok(run.status === 0 && run.stdout.includes("Usage:"), "--help prints the usage and exits 0 without a repository",
        `exit ${run.status}: ${run.stderr}`);
};

// The install plan, from an upstream and a target held in memory: the upstream as a list of commits,
// oldest first, each mapping a path to its text or to { text, exec } or { link }; the target as a
// map of the same shape. Everything plan() reads crosses a repo-view, and repoView.fromMap reads
// exactly this shape, so a whole install is a row here rather than a clone and a temp tree -- and
// the view a row hands the installer is the same implementation a real run hands it, rather than a
// stand-in free to answer differently.
// Which leaves this fixture with only what a map cannot know on its own: which commit is which.
function memoryUpstream(commits) {
    const held = new Map(commits);
    return {
        at: sha => repoView.fromMap(held.get(sha) || {}),
        has: sha => held.has(sha),
        // Newest first, as `git log` gives them, from a list written oldest first.
        history: file => commits.filter(([, files]) => file in files).map(([sha]) => sha).reverse(),
    };
}

exports.installPlanCoversEveryCase = function installPlanCoversEveryCase(t) {
    const harness = installer();
    if (!harness) { t.skip("the install plan: the installer is the upstream's own, not installed here"); return; }
    const up = memoryUpstream([
        ["c1", {
            ".githooks/pre-commit": { text: "hook v1\n", exec: true },
            "AGENTS.md": "# Agents\nold rule\n",
            "notes.md": "one\ntwo\nthree\n",
            ".claude/agents": { link: ".agents/agents" },
            "licences.tsv": "# table\nup\tMIT\tv1\ngone\tMIT\tv1\n",
            "src/old.md": "old\n",
        }],
        ["c2", {
            ".githooks/pre-commit": { text: "hook v2\n", exec: true },
            "AGENTS.md": "# Agents\nnew rule\n",
            "notes.md": "one\ntwo\nthree upstream\n",
            ".claude/agents": { link: ".agents/agents" },
            ".claude/skills/a": { link: "../../.agents/skills/a" },
            ".agents/skills/a/SKILL.md": "skill a\n",
            ".agents/skills/a/run.sh": { text: "run\n", exec: true },
            ".agents/skills/mine/SKILL.md": "the upstream's mine\n",
            "skills-lock.json": JSON.stringify({ skills: { a: { source: "up" }, shared: { source: "up" } } }),
            "src/README.md": "src\n",
            "README.md": "readme\n",
            "tests/fixtures/x.md": "x\n",
            "tools/docs-site/astro.mjs": "astro\n",
            "licences.tsv": "# table\nup\tMIT\tv2\n",
            "src/old.md": "old\n",
        }],
    ]);
    const rows = [
        { path: "tests/fixtures/", policy: "template" },
        { path: "tools/docs-site/", policy: "optional:astro-docs" },
        { path: "README.md", policy: "skip" },
        { path: "src/", policy: "seed" },
        { path: "AGENTS.md", policy: "reconcile" },
        { path: "licences.tsv", policy: "union" },
        { path: "skills-lock.json", policy: "skills" },
        { path: ".agents/skills/", policy: "skills" },
        { path: ".claude/skills/", policy: "skills" },
    ];
    const run = (files, previous, options = {}) => harness.plan({
        upstream: up, target: repoView.fromMap(files), rows, head: "c2", ref: "master", previous,
        options: { dryRun: false, adopt: false, quiet: true, check: true, wants: () => false, ...options },
        stamp: { installer: "test" },
    });
    const pick = (p, file) => p.entries.find(e => e.file === file) || {};
    const show = e => JSON.stringify({ ...e, write: typeof e.write === "string" ? e.write : e.write && "<bytes>" });
    const is = (e, want, why) => {
        const ok = Object.entries(want).every(([k, v]) => e[k] === v);
        t.ok(ok, `install plan: ${why}`, `got ${show(e)}\nexpected ${JSON.stringify(want)}`);
    };

    const fresh = run({}, null);
    is(pick(fresh, ".githooks/pre-commit"), { outcome: "written", bucket: "written", write: "hook v2\n", exec: true }, "a first install writes a hook, executable");
    is(pick(fresh, "src/README.md"), { outcome: "created", bucket: "seeded", write: "src\n" }, "a seed file is created when absent");
    is(pick(fresh, "README.md"), { outcome: "absent", bucket: null, write: undefined }, "a skipped file the target lacks is named, not written");
    is(pick(fresh, "tests/fixtures/x.md"), { bucket: "template", silent: true, write: undefined }, "the upstream's own files are never installed");
    is(pick(fresh, "tools/docs-site/astro.mjs"), { bucket: "template", silent: true, write: undefined }, "an optional part nobody asked for is not installed");
    is(pick(fresh, ".claude/agents"), { outcome: "written", link: ".agents/agents", replace: false }, "a link is planned as a link");
    is(pick(fresh, ".claude/skills/a"), { mkdir: true, link: undefined }, "a per-skill link is left to relink, its folder made");
    is(pick(fresh, ".agents/skills/a/SKILL.md"), { bucket: "written", write: "skill a\n", silent: true }, "a skill's files are written without a line each");
    is(pick(fresh, ".agents/skills/a/run.sh"), { exec: true }, "a skill's script lands executable");
    is(pick(fresh, ".agents/skills/a  (2 file(s))"), { outcome: "added", policy: "skills" }, "a skill is reported once, by name");
    is(pick(fresh, "MEMORY.md"), { outcome: "created", bucket: "seeded" }, "a first install lays down the skeletons");
    t.ok((pick(fresh, "MEMORY.md").write || "").includes("- **Language:** <language>"), "install plan: the MEMORY.md skeleton carries the facts", pick(fresh, "MEMORY.md").write);
    const receipt = JSON.parse(pick(fresh, "harness-lock.json").write || "{}");
    t.ok(receipt.commit === "c2" && receipt.ref === "master" && receipt.installer === "test", "install plan: the receipt records the upstream commit and the run", JSON.stringify(receipt));
    t.ok(fresh.base === null && fresh.notices.length === 0, "install plan: a first install has no base and nothing to warn about", fresh.notices.join("\n"));
    // What plan-entry.js promises, checked against a whole plan rather than a constructed entry: an
    // install is halfway through somebody's repository by the time apply() reaches the line it cannot
    // print, so the plan is wrong before it is applied or it is not wrong at all.
    const malformed = fresh.entries.filter(e => !e.phase && !e.silent
        && !(typeof e.policy === "string" && typeof e.mode === "string" && typeof e.outcome === "string"));
    t.ok(!malformed.length, "install plan: every entry that is printed carries the columns it prints", malformed.map(show).join("\n"));
    t.ok(!fresh.entries.some(e => !e.phase && !e.file), "install plan: every entry that is not a heading is about a path", "");

    const target = {
        ".githooks/pre-commit": "hook v1\n",
        "notes.md": "zero\none\ntwo\nthree\n",
        "AGENTS.md": "# Agents\r\nold rule\r\n",
        "MEMORY.md": "# Project memory\n",
        ".claude/agents": { link: ".agents/agents" },
        "skills-lock.json": JSON.stringify({ skills: { mine: { source: "me" }, shared: { source: "me" } } }),
        "licences.tsv": "# table\nup\tMIT\tv1\ngone\tMIT\tv1\n",
    };
    const update = run(target, { commit: "c1", ref: "master" });
    is(pick(update, ".githooks/pre-commit"), { outcome: "written", write: "hook v2\n", exec: true }, "an untouched file takes the upstream's");
    is(pick(update, "notes.md"), { outcome: "merged", bucket: "merged", write: "zero\none\ntwo\nthree upstream\n" }, "an edited file keeps its edit and gains the upstream's");
    is(pick(update, "AGENTS.md"), { outcome: "written", write: "# Agents\r\nnew rule\r\n" }, "a CRLF copy nobody edited is updated in its own endings");
    is(pick(update, "MEMORY.md"), { outcome: "yours", bucket: null, write: undefined }, "an existing skeleton is left alone");
    is(pick(update, ".claude/agents"), { outcome: "unchanged", link: undefined }, "a link already in place is left alone");
    is(pick(update, ".agents/skills/mine  (1 file(s))"), { outcome: "yours" }, "a skill the project vendored under the same name stays the project's");
    const lock = JSON.parse(pick(update, "skills-lock.json").write || "{}").skills || {};
    t.ok(lock.shared.source === "me" && lock.a.source === "up" && lock.mine.source === "me", "install plan: skills-lock.json is the union, the project's entry winning", JSON.stringify(lock));

    is(pick(update, "licences.tsv"), { outcome: "merged", write: "# table\nup\tMIT\tv2\ngone\tMIT\tv1\n" },
        "a union table takes the upstream's rows and keeps the one it dropped, whose skill stays here");
    const kept = run({ ...target, "licences.tsv": "# table\nup\tMIT\tv2\ngone\tMIT\tv1\n" }, { commit: "c1", ref: "master" });
    is(pick(kept, "licences.tsv"), { outcome: "unchanged", bucket: null, write: undefined }, "a union table already holding the kept row is unchanged");

    // What the project deleted stays deleted: a seed file the recorded commit shipped, and a skeleton
    // the receipt knew. A first install, and a skeleton newer than the receipt, still lay them down.
    is(pick(fresh, "src/old.md"), { outcome: "created", write: "old\n" }, "a first install seeds every seed file");
    is(pick(update, "src/old.md"), { outcome: "deleted here", bucket: null, write: undefined }, "a seed file the recorded commit shipped and the project deleted stays deleted");
    is(pick(update, "src/README.md"), { outcome: "created", write: "src\n" }, "a seed file new since the recorded commit is seeded");
    is(pick(update, "TODO.md"), { outcome: "deleted here", write: undefined }, "a skeleton the project deleted stays deleted");
    const older = run(target, { commit: "c1", ref: "master", skeletons: ["MEMORY.md", "CONTEXT.md"] });
    is(pick(older, "TODO.md"), { outcome: "created", bucket: "seeded" }, "a skeleton newer than the receipt is laid down");
    // GLOSSARY.md arrived after CONTEXT.md, so a repo installed before the split gains it on an update,
    // and what it gains is a glossary the check accepts.
    is(pick(older, "GLOSSARY.md"), { outcome: "created", bucket: "seeded" }, "a repo installed before the glossary had a file of its own gains one");
    // A receipt from before the list (0.1.0 to 0.3.4) knew the three skeletons of its day, not today's
    // table: GLOSSARY.md arrives, and the TODO.md the project deleted stays deleted.
    const unlisted = run(target, { commit: "c1", ref: "master" });
    is(pick(unlisted, "GLOSSARY.md"), { outcome: "created", bucket: "seeded" }, "a receipt with no skeleton list still gains the glossary added since");
    is(pick(unlisted, "TODO.md"), { outcome: "deleted here", write: undefined }, "a receipt with no skeleton list keeps a deleted TODO.md deleted");
    const laid = glossary.check(pick(older, "GLOSSARY.md").write || "", lib.checkout);
    t.ok(!laid.problems.length && laid.terms === 0, "install plan: the GLOSSARY.md skeleton is a glossary with no terms yet", laid.problems.join("\n") || laid.summary);
    t.ok(JSON.parse(pick(update, "harness-lock.json").write).skeletons.includes("TODO.md"), "install plan: the receipt lists the skeletons it knew", pick(update, "harness-lock.json").write);
    t.ok(pick(update, "harness-lock.json").write.includes('  "skeletons": ["MEMORY.md", "CONTEXT.md", "GLOSSARY.md", "TODO.md"]\n'),
        "install plan: the receipt writes the list on one line, as Prettier does", pick(update, "harness-lock.json").write);

    const stale = run({ ".githooks/pre-commit": "hook mine\n", "AGENTS.md": "# Agents\nold rule\n", ".claude/agents": ".agents/agents" }, null);
    t.ok(stale.notices.some(n => n.includes("predates the receipt")), "install plan: a harness with no receipt is named", stale.notices.join("\n"));
    is(pick(stale, ".githooks/pre-commit"), { outcome: "yours, no base", bucket: "kept", write: undefined, exec: true }, "with no base an edited hook is kept, and still made executable");
    is(pick(stale, "AGENTS.md"), { outcome: "written", write: "# Agents\nnew rule\n" }, "a reconcile file finds its base in the upstream's history");
    is(pick(stale, ".claude/agents"), { outcome: "yours", bucket: "kept", link: undefined }, "a link checked out as a file is kept without --adopt");

    const adopted = run({ ".githooks/pre-commit": "hook mine\n", ".claude/agents": ".agents/agents" }, null, { adopt: true });
    t.ok(adopted.notices.some(n => n.includes("--adopt was given")), "install plan: --adopt says what it replaces", adopted.notices.join("\n"));
    is(pick(adopted, ".githooks/pre-commit"), { outcome: "adopted", write: "hook v2\n" }, "--adopt takes the upstream's copy over an edit");
    is(pick(adopted, ".claude/agents"), { outcome: "merged", link: ".agents/agents", replace: true }, "--adopt replaces a link checked out as a file");

    const moved = run({ ".claude/agents": { link: "elsewhere" } }, { commit: "c1" });
    is(pick(moved, ".claude/agents"), { outcome: "merged", link: ".agents/agents", replace: true }, "a link pointing elsewhere is repointed");
    const gone = run({}, { commit: "rewritten" });
    t.ok(gone.base === null && gone.notices.some(n => n.includes("is not in")), "install plan: a recorded commit the upstream lost leaves no base", gone.notices.join("\n"));
    const again = run({}, { commit: "c2" }, { adopt: true });
    t.ok(again.notices.some(n => n.includes("already at")), "install plan: --adopt at the recorded commit runs anyway, and says so", again.notices.join("\n"));
    const docs = run({}, null, { wants: name => name === "astro-docs" });
    is(pick(docs, "tools/docs-site/astro.mjs"), { outcome: "created", bucket: "seeded", write: "astro\n" }, "an optional part the run asked for is seeded");
    const late = run({}, { commit: "c2" }, { wants: name => name === "astro-docs" });
    is(pick(late, "tools/docs-site/astro.mjs"), { outcome: "created", write: "astro\n" }, "an optional part asked for at the recorded commit is still seeded");
    t.ok(late.notices.some(n => n.includes("only the optional part")), "install plan: a run at the recorded commit for an optional part says so", late.notices.join("\n"));

    // Whether main() stops at "nothing to update": an optional part asked for is something to do.
    const asks = flags => ({ adopt: false, wants: name => flags.includes(name) });
    for (const [previous, options, want, why] of [
        [{ commit: "c2" }, asks([]), true, "the recorded commit with nothing asked for has nothing to do"],
        [{ commit: "c2" }, asks(["astro-docs"]), false, "--astro-docs at the recorded commit still runs"],
        [{ commit: "c2" }, { ...asks([]), adopt: true }, false, "--adopt at the recorded commit still runs"],
        [{ commit: "c1" }, asks([]), false, "an older recorded commit runs"],
        [null, asks([]), false, "a first install runs"],
    ]) t.ok(harness.upToDate(previous, "c2", options, ["astro-docs"]) === want, `install plan: ${why}`, JSON.stringify(previous));

    // A dry run says the plan's lines and touches nothing: apply is given an edit over an empty map,
    // which has to come back as empty as it went in while every entry is still reported.
    const edit = repoEdit.mapEdit({});
    const said = [];
    const done = harness.apply(fresh.entries, edit, { dryRun: true, quiet: false }, m => said.push(m));
    const out = said.join("\n");
    t.ok(/merge\s+100755\s+written\s+\.githooks\/pre-commit/.test(out) && !out.includes("harness-lock.json"),
        "install plan: a dry run says each path's line, and nothing silent", out);
    t.ok(!edit.view().list("").length && done.length === fresh.entries.filter(e => !e.phase).length,
        "install plan: a dry run writes nothing", `${done.length} entries; the map holds ${JSON.stringify(edit.view().list(""))}`);
};

// ADR-0009/D-6 for agents: the upstream moved them into the catalog, and an update takes away each
// tracked copy the upstream shipped at the base, edited or not, so it cannot shadow the catalog's.
exports.installPlanMovesAgentsToTheCatalog = function installPlanMovesAgentsToTheCatalog(t) {
    const harness = installer();
    if (!harness) { t.skip("agents to the catalog: the installer is the upstream's own, not installed here"); return; }
    const up = memoryUpstream([
        ["c1", { ".agents/agents/engineer.md": "engineer v1\n", ".agents/agents/devops.md": "devops v1\n" }],
        ["c2", { ".agents/catalog/agents/engineer.md": "engineer v2\n", ".agents/catalog/agents/devops.md": "devops v2\n",
            ".agents/catalog/agents/marketing.md": "marketing\n" }],
    ]);
    const run = (files, previous, options = {}) => harness.plan({
        upstream: up, target: repoView.fromMap(files), rows: [], head: "c2", ref: "master", previous,
        options: { dryRun: false, adopt: false, quiet: true, check: true, wants: () => false, ...options },
    });
    const removed = p => p.entries.filter(e => e.remove).map(e => e.file).sort().join(", ");
    const target = {
        ".agents/agents/engineer.md": "engineer v1, edited\n",
        ".agents/agents/devops.md": { link: "../catalog/agents/devops.md" },
        ".agents/agents/marketing.md": "the project's marketing\n",
        ".agents/agents/mine.md": "the project's own\n",
    };
    const update = run(target, { commit: "c1", ref: "master" });
    t.ok(removed(update) === ".agents/agents/engineer.md",
        "agents to the catalog: a shipped agent goes, edited or not; a generated link, a name never shipped and the project's own stay",
        removed(update));
    const e = update.entries.find(x => x.remove) || {};
    t.ok(e.outcome === "removed" && e.bucket === "removed", "agents to the catalog: the removal is reported in its own bucket", JSON.stringify(e));
    t.ok(!removed(run(target, null)), "agents to the catalog: a first install removes nothing", removed(run(target, null)));
    t.ok(removed(run(target, null, { adopt: true })) === ".agents/agents/engineer.md, .agents/agents/marketing.md",
        "agents to the catalog: --adopt with no base removes every copy of a catalog agent", removed(run(target, null, { adopt: true })));
    t.ok(!removed(run({}, { commit: "c1", ref: "master" })), "agents to the catalog: nothing to remove when the target holds none");

    const edit = repoEdit.mapEdit(target);
    const said = [];
    harness.apply(update.entries, edit, { dryRun: false, quiet: false }, m => said.push(m));
    t.ok(edit.view().lstat(".agents/agents/engineer.md") === null && edit.view().lstat(".agents/agents/devops.md").link,
        "agents to the catalog: applying the plan takes the file away and leaves the link", said.join("\n"));
    const summary = harness.summarise({ entries: update.entries, base: "c1", head: "c2", ref: "master", target: "t", options: { quiet: true } }).join("\n");
    t.ok(summary.includes("removed, now in the catalog (1):\n  .agents/agents/engineer.md"), "agents to the catalog: the summary lists what was removed", summary);
};

// SPEC-0004/D-7: the same move for skills, a folder at a time, with the catalog installed by the
// skills policy. The tracked copy of a skill the base shipped goes; the profile links it afterwards.
exports.installPlanMovesSkillsToTheCatalog = function installPlanMovesSkillsToTheCatalog(t) {
    const harness = installer();
    if (!harness) { t.skip("skills to the catalog: the installer is the upstream's own, not installed here"); return; }
    const skill = (name, v) => `---\nname: ${name}\ndescription: ${v}\n---\n`;
    const up = memoryUpstream([
        ["c1", { ".agents/skills/tdd/SKILL.md": skill("tdd", "v1"), ".agents/skills/tdd/refs/a.md": "a\n", ".agents/skills/retro/SKILL.md": skill("retro", "v1") }],
        ["c2", { ".agents/catalog/skills/tdd/SKILL.md": skill("tdd", "v2"), ".agents/catalog/skills/tdd/refs/a.md": "a\n",
            ".agents/catalog/skills/retro/SKILL.md": skill("retro", "v2"), ".agents/catalog/skills/mine/SKILL.md": skill("mine", "v2") }],
    ]);
    const rows = [{ path: "skills-lock.json", policy: "skills" }, { path: ".agents/skills/", policy: "skills" }, { path: ".agents/catalog/skills/", policy: "skills" }];
    const run = (files, previous) => harness.plan({
        upstream: up, target: repoView.fromMap(files), rows, head: "c2", ref: "master", previous,
        options: { dryRun: false, adopt: false, quiet: true, check: true, wants: () => false },
    });
    const removed = p => p.entries.filter(e => e.remove).map(e => e.file).sort().join(", ");
    const target = {
        ".agents/skills/tdd/SKILL.md": skill("tdd", "v1, edited"), ".agents/skills/tdd/refs/a.md": "a\n",
        ".agents/skills/retro": { link: "../catalog/skills/retro" },
        ".agents/skills/mine/SKILL.md": skill("mine", "the project's"),
    };
    const update = run(target, { commit: "c1", ref: "master" });
    t.ok(removed(update) === ".agents/skills/tdd",
        "skills to the catalog: a shipped skill's folder goes, edited or not; a generated link and a name never shipped stay", removed(update));
    const written = update.entries.filter(e => e.write !== undefined).map(e => e.file);
    t.ok(written.includes(".agents/catalog/skills/tdd/SKILL.md") && written.includes(".agents/catalog/skills/mine/SKILL.md"),
        "skills to the catalog: the catalog is installed by the skills policy", written.join(", "));
    t.ok(!removed(run(target, null)), "skills to the catalog: a first install removes nothing");

    const edit = repoEdit.mapEdit(target);
    harness.apply(update.entries, edit, { dryRun: false, quiet: true }, () => {});
    t.ok(!edit.view().exists(".agents/skills/tdd") && edit.view().read(".agents/catalog/skills/tdd/SKILL.md") === skill("tdd", "v2")
        && edit.view().lstat(".agents/skills/retro").link,
        "skills to the catalog: applying the plan takes the folder away, writes the catalog and leaves the link");
};

// A skill the upstream drops (duck-debt, in 0.10.0): the skills policy only adds and updates, so the
// run removes a dropped skill's untouched folder and its lock entry itself, and leaves an edited one.
exports.installPlanRemovesDroppedSkills = function installPlanRemovesDroppedSkills(t) {
    const harness = installer();
    if (!harness) { t.skip("dropped skills: the installer is the upstream's own, not installed here"); return; }
    const skill = name => `---\nname: ${name}\ndescription: ${name}\n---\n`;
    const lock = names => JSON.stringify({ version: 1, skills: Object.fromEntries(names.map(n => [n, { source: "x/y" }])) }, null, 2) + "\n";
    const up = memoryUpstream([
        ["c1", { "skills-lock.json": lock(["tdd", "gone", "touched"]), ".agents/skills/tdd/SKILL.md": skill("tdd"),
            ".agents/skills/gone/SKILL.md": skill("gone"), ".agents/skills/gone/refs/a.md": "a\n", ".agents/skills/touched/SKILL.md": skill("touched") }],
        ["c2", { "skills-lock.json": lock(["tdd"]), ".agents/catalog/skills/tdd/SKILL.md": skill("tdd") }],
    ]);
    const rows = [{ path: "skills-lock.json", policy: "skills" }, { path: ".agents/skills/", policy: "template" }, { path: ".agents/catalog/skills/", policy: "skills" }];
    const target = {
        "skills-lock.json": lock(["tdd", "gone", "touched", "ours"]), ".agents/skills/tdd/SKILL.md": skill("tdd"),
        ".agents/skills/gone/SKILL.md": skill("gone").replace(/\n/g, "\r\n"), ".agents/skills/gone/refs/a.md": "a\n",
        ".agents/skills/touched/SKILL.md": skill("touched") + "ours\n", ".agents/skills/ours/SKILL.md": skill("ours"),
    };
    const run = previous => harness.plan({
        upstream: up, target: repoView.fromMap(target), rows, head: "c2", ref: "master", previous,
        options: { dryRun: false, adopt: false, quiet: true, check: true, wants: () => false },
    });
    const update = run({ commit: "c1", ref: "master" });
    const removed = update.entries.filter(e => e.remove).map(e => e.file).sort().join(", ");
    t.ok(removed === ".agents/skills/gone, .agents/skills/tdd",
        "dropped skills: an untouched dropped skill goes, CRLF or not, beside the one that moved; an edited one and the project's stay", removed);
    t.ok(update.notices.some(n => n.startsWith(".agents/skills/touched:")), "dropped skills: the edited one is named in a notice", update.notices.join("\n"));
    const written = update.entries.find(e => e.file === "skills-lock.json" && e.write !== undefined);
    const names = written ? Object.keys(JSON.parse(written.write).skills).sort().join(", ") : "";
    t.ok(names === "ours, tdd, touched", "dropped skills: the lock loses the removed skill's entry and keeps the rest", names);
    t.ok(!run(null).entries.some(e => e.remove), "dropped skills: without a base nothing is removed");
};

// SPEC-0001, and the whole reason bytes() is a question of its own rather than a flag on read(). A
// skill ships a logo, and until repo-view there was no way to put a file with a zero byte in it in
// front of plan(): the stand-in this table used answered a bytes read by re-encoding its own string,
// so decideBinary and planSkills' binary branch never once ran here. What they are guarding against
// is a blob decoded as UTF-8 and written back, where every byte outside ASCII becomes U+FFFD -- the
// logo installs broken, and no later run ever agrees with the upstream about it either.
exports.installPlanHandlesBinaryContent = function installPlanHandlesBinaryContent(t) {
    const harness = installer();
    if (!harness) { t.skip("binary content: the installer is the upstream's own, not installed here"); return; }
    // 0x00 is what makes it binary to Git and to the installer; 0xff is what a decode would destroy.
    const v1 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0xff]);
    const v2 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x02, 0xff]);
    const lock = JSON.stringify({ skills: { a: { source: "up" } } });
    const up = memoryUpstream([
        ["c1", { "logo.png": v1, ".agents/skills/a/icon.png": v1 }],
        ["c2", { "logo.png": v2, ".agents/skills/a/icon.png": v2, "skills-lock.json": lock }],
    ]);
    const rows = [{ path: "skills-lock.json", policy: "skills" }, { path: ".agents/skills/", policy: "skills" }];
    const run = (files, previous) => harness.plan({
        upstream: up, target: repoView.fromMap(files), rows, head: "c2", ref: "master", previous,
        options: { dryRun: false, adopt: false, quiet: true, check: true, wants: () => false },
    });
    const pick = (p, file) => p.entries.find(e => e.file === file) || {};
    const bytes = (e, want, why) => t.ok(Buffer.isBuffer(e.write) && e.write.equals(want),
        `binary content: ${why}`, Buffer.isBuffer(e.write) ? e.write.toString("hex") : JSON.stringify(e.write));

    const fresh = pick(run({}, null), "logo.png");
    bytes(fresh, v2, "a first install writes the upstream's bytes, byte for byte");
    const skill = pick(run({}, null), ".agents/skills/a/icon.png");
    bytes(skill, v2, "and a skill's binary file the same way, whole");

    const at = { commit: "c1", ref: "master" };
    const same = run({ "logo.png": v2, ".agents/skills/a/icon.png": v2 }, at);
    t.ok(pick(same, "logo.png").outcome === "unchanged" && pick(same, "logo.png").write === undefined,
        "binary content: a copy already holding the upstream's bytes is unchanged", JSON.stringify(pick(same, "logo.png").outcome));
    t.ok(pick(same, ".agents/skills/a/icon.png").file === undefined,
        "binary content: an unchanged skill file is not rewritten either", JSON.stringify(pick(same, ".agents/skills/a/icon.png")));

    // The project replaced the logo with its own. Nothing merges a Buffer, so it is kept whole.
    const mine = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x09, 0xfe]);
    const theirs = run({ "logo.png": mine }, at);
    t.ok(pick(theirs, "logo.png").outcome === "yours, binary" && pick(theirs, "logo.png").write === undefined,
        "binary content: a binary file the project replaced is kept, never merged", JSON.stringify(pick(theirs, "logo.png")));
    // The same file untouched since the recorded commit takes the upstream's, which is the branch
    // that needs the base read as bytes rather than as text.
    const moved = run({ "logo.png": v1 }, at);
    bytes(pick(moved, "logo.png"), v2, "a binary file nobody touched since the base takes the upstream's");
};

// A --diff3 conflict whose project side shares no line with the base is a section the project
// dropped or replaced, and stays so.
exports.mergeSettlesDroppedSections = function mergeSettlesDroppedSections(t) {
    const harness = installer();
    if (!harness) { t.skip("settleDropped: the installer is the upstream's own, not installed here"); return; }
    const H = (ours, base, theirs) => `top\n<<<<<<< yours\n${ours}||||||| upstream (base)\n${base}=======\n${theirs}>>>>>>> upstream (new)\nend\n`;
    for (const [merged, text, conflicts, why] of [
        [H("dist/\n", "harness a\nharness b\n", "harness a\n"), "top\ndist/\nend\n", false, "a section the project replaced keeps the project's lines"],
        [H("", "harness a\nharness b\n", "harness a\n"), "top\nend\n", false, "a section the project deleted stays deleted"],
        [H("harness a\nmine\n", "harness a\n", "harness a\ntheirs\n"), "top\n<<<<<<< yours\nharness a\nmine\n=======\nharness a\ntheirs\n>>>>>>> upstream (new)\nend\n", true, "a section both edited stays a conflict, without the base"],
        [H("mine\n", "", "theirs\n"), "top\n<<<<<<< yours\nmine\n=======\ntheirs\n>>>>>>> upstream (new)\nend\n", true, "both adding at one place stays a conflict"],
    ]) {
        const got = harness.settleDropped(merged);
        t.ok(got.text === text && got.conflicts === conflicts, `settleDropped: ${why}`, JSON.stringify(got));
    }
};

// The installer lays down MEMORY.md's facts from the table the gate reads, every one a placeholder:
// all of them in a plain repo, all but the name and purpose beside an INTENT.md. Either skeleton is
// unanswered as a whole, so a fresh install is blocked until project-init runs.
exports.memorySkeletonDefersToIntent = function memorySkeletonDefersToIntent(t) {
    const inst = installer();
    if (!inst) { t.skip("memory skeleton: no scripts/update-harness.js"); return; }
    const header = ["# Project memory", ""];
    const labels = projectFacts.FACTS.map(f => f.label);
    const plain = inst.skeletonLines("MEMORY.md", header, false).join("\n");
    const plainFacts = projectFacts.readFacts({ memory: plain });
    t.ok(labels.every(l => plainFacts[l] === ""), "memory skeleton: every fact, as a placeholder, without an INTENT.md", plain);
    const beside = inst.skeletonLines("MEMORY.md", header, true).join("\n");
    const besideFacts = projectFacts.readFacts({ memory: beside });
    t.ok(besideFacts.Name === null && besideFacts.Purpose === null && besideFacts.Language === "" && beside.includes("INTENT.md"),
        "memory skeleton: no name or purpose beside an INTENT.md", beside);
    t.ok(inst.skeletonLines("TODO.md", header, false) === header, "memory skeleton: other skeletons are left as written", "");
};

// The receipt names the released tool that wrote the tree. package.json says 0.0.0 everywhere but
// inside the published package, so a checkout goes by its release tag, and a checkout on no tag, or
// on a tag that is not a release, names no package at all.
exports.installerStampNamesOnlyAReleasedVersion = function installerStampNamesOnlyAReleasedVersion(t) {
    const inst = installer();
    if (!inst) { t.skip("installer stamp: no scripts/update-harness.js"); return; }
    const name = "@salaros/ai-harness";
    const cases = [
        [{ name, version: "0.3.0", tag: null }, `${name}@0.3.0`, "the published package names the version the release wrote into it"],
        [{ name, version: "0.3.0", tag: "0.2.9" }, `${name}@0.3.0`, "the package's own version wins over a tag"],
        [{ name, version: "0.0.0", tag: "0.3.0" }, `${name}@0.3.0`, "a checkout on a release tag names that tag"],
        [{ name, version: "0.0.0", tag: null }, undefined, "a checkout on no tag names no package"],
        [{ name, version: "0.0.0", tag: "v0.2.3" }, undefined, "a v-prefixed tag is not a release and names nothing"],
        [{ name, version: undefined, tag: null }, undefined, "a package without a version names nothing"],
        [{ name: undefined, version: "0.3.0", tag: null }, undefined, "a package without a name names nothing"],
    ];
    for (const [input, want, why] of cases) {
        const got = inst.installerStamp(input);
        t.ok(got.installer === want && (want !== undefined || !("installer" in got)), `installer stamp: ${why}`, JSON.stringify({ input, got }));
    }
};

// The command line the run clones the upstream with, which is how every install that did not pass
// --from begins. Nothing in the suite clones, so for as long as the arguments were built inline the
// only thing standing behind that line was whether it happened to be written correctly: one stale
// identifier left from a refactor made `npx @salaros/ai-harness` crash before it said anything, and
// every check here still passed, because each one arrives holding a --from. Asking for the arguments
// rather than the clone puts that line where a check can read it.
exports.theUpstreamIsClonedWithArgumentsThatName = function theUpstreamIsClonedWithArgumentsThatName(t) {
    const inst = installer();
    if (!inst) { t.skip("clone arguments: no scripts/update-harness.js"); return; }
    const args = inst.cloneArgs("0.5.1", "/tmp/harness-x");
    const at = name => args.indexOf(name);
    t.ok(at("clone") >= 0, "clone arguments: the run clones", args.join(" "));
    t.ok(args[at("--branch") + 1] === "0.5.1", "clone arguments: the ref asked for is the branch cloned", args.join(" "));
    t.ok(args[args.length - 1] === "/tmp/harness-x", "clone arguments: the temporary directory is where it lands", args.join(" "));
    t.ok(args[args.length - 2] === "https://github.com/salaros/ai-harness.git", "clone arguments: the upstream is what it clones from", args.join(" "));
    // Windows stops at 260 characters and the harness ships skills nested deeper than that, so a
    // clone without this reads as a checkout missing most of its files rather than as a failure.
    t.ok(args.slice(0, at("clone")).join(" ") === "-c core.longpaths=true",
        "clone arguments: core.longpaths is set before the subcommand, where git takes it", args.join(" "));
};

// The chain table moved from AGENTS.md to the docs-chain skill. Every way a target can meet that
// move: no AGENTS.md, one of its own, and an update from a release that still had the table there.
exports.installPlanMovesTheChainTable = function installPlanMovesTheChainTable(t) {
    const harness = installer();
    if (!harness) { t.skip("the chain table's move: the installer is the upstream's own, not installed here"); return; }
    const FILE = chainTable.FILE;
    const row = (stage, skill) => `| ${stage} | \`docs/${stage.toLowerCase()}/\` | \`${skill}\` |\n`;
    const HEAD = "| Stage | Lives in | Skill |\n| --- | --- | --- |\n";
    const block = (arrows, ...rows) => `${arrows}\n\n${HEAD}${rows.join("")}`;
    const old = block("BRD → PRD → ADR", row("BRD", "brd"), row("PRD", "prd"), row("ADR", "grill"));
    const now = block("BRD → PRD → ADR → SPEC", row("BRD", "brd"), row("PRD", "prd"), row("ADR", "grill"), row("SPEC", "spec"));
    const agents = table => `# Agents\n\n## Documentation\n\nOne chain:\n\n${table}\nRead the rules.\n\n## Working here\n\n- Push.\n`;
    const pointer = "# Agents\n\n## Documentation\n\nLoad docs-chain.\n\n## Working here\n\n- Push.\n";
    const skill = table => `---\nname: docs-chain\n---\n\n${table}\nSteps.\n`;
    const up = memoryUpstream([
        ["c1", { "AGENTS.md": agents(old) }],
        ["c2", { "AGENTS.md": pointer, [FILE]: skill(now) }],
        ["c3", { "AGENTS.md": pointer, [FILE]: skill(now).replace("Steps.", "More steps.") }],
    ]);
    const rows = [
        { path: "AGENTS.md", policy: "reconcile" },
        { path: FILE, policy: "merge" },
        { path: ".agents/catalog/skills/", policy: "skills" },
    ];
    const run = (files, commit, options = {}, head = "c2") => {
        const p = harness.plan({
            upstream: up, target: repoView.fromMap(files), rows, head, ref: "master", previous: commit && { commit },
            options: { dryRun: false, adopt: false, quiet: true, check: true, wants: () => false, ...options }, stamp: {},
        });
        const at = file => p.entries.find(e => e.file === file) || {};
        return { agents: at("AGENTS.md"), table: at(FILE), notices: p.notices.join("\n") };
    };
    const is = (ok, why, got) => t.ok(ok, `chain table's move: ${why}`, JSON.stringify(got, null, 1));

    const fresh = run({}, null);
    is(fresh.agents.write === pointer && fresh.table.write === skill(now), "a repo with no AGENTS.md gets the pointer and the skill", fresh);

    const own = run({ "AGENTS.md": "# Ours\n\nTabs, always.\n" }, null);
    is(own.agents.outcome === "yours appended" && own.agents.write.startsWith(pointer.trimEnd()) && own.agents.write.includes("Tabs, always.")
        && chainTable.block(own.agents.write) === null && own.table.write === skill(now),
        "a repo with an AGENTS.md of its own keeps it under the pointer, and gains no table there", own);

    const untouched = run({ "AGENTS.md": agents(old) }, "c1");
    is(untouched.agents.write === pointer && untouched.table.write === skill(now) && !untouched.notices.includes(FILE),
        "an update takes an unedited table out of AGENTS.md, with nothing to say", untouched);

    // A stage's skill renamed and a rule of the project's own elsewhere in the file: both survive, each where it belongs.
    const renamed = old.replace("`prd`", "`our-prd`");
    const edited = agents(renamed).replace("- Push.", "- Push.\n- Never on Friday.");
    const merged = now.replace("`prd`", "`our-prd`");
    const pushed = pointer.replace("- Push.", "- Push.\n- Never on Friday.");
    const moved = run({ "AGENTS.md": edited }, "c1");
    is(moved.table.write === skill(merged) && moved.table.bucket === "merged" && moved.agents.write === pushed && moved.notices.includes(FILE),
        "an edited row moves to the skill beside the upstream's new stage, and is named", moved);
    const crlf = run({ "AGENTS.md": scriptsLib.asFound(edited, true) }, "c1");
    is(crlf.agents.write === scriptsLib.asFound(pushed, true) && crlf.table.write === skill(merged), "a CRLF AGENTS.md keeps its endings, and the table's edit still moves", crlf);
    const receiptless = run({ "AGENTS.md": edited }, null);
    is(receiptless.table.write === skill(merged) && receiptless.agents.write === pushed, "with no receipt the base is recovered from the upstream's history", receiptless);

    // A dropped stage is a line of arrows and a row, and the upstream changed the arrows too.
    const dropped = run({ "AGENTS.md": agents(block("BRD → ADR", row("BRD", "brd"), row("ADR", "grill"))) }, "c1");
    is(dropped.agents.write === pointer && !dropped.table.write.includes("docs/prd/") && dropped.table.write.includes("docs/spec/"),
        "a stage the project dropped stays dropped, and the upstream's new one arrives", dropped);

    // Two edits in one place the merge cannot settle: marked in the skill's file, and AGENTS.md is clean.
    const both = memoryUpstream([
        ["c1", { "AGENTS.md": agents(old) }],
        ["c2", { "AGENTS.md": pointer, [FILE]: skill(old.replace(row("PRD", "prd") + row("ADR", "grill"), row("PRD", "prd") + row("EARS", "ears") + row("ADR", "adr"))) }],
    ]);
    const clash = harness.plan({
        upstream: both, target: repoView.fromMap({ "AGENTS.md": agents(old.replace(row("ADR", "grill"), row("RFC", "rfc") + row("ADR", "grill"))) }),
        rows, head: "c2", ref: "master", previous: { commit: "c1" },
        options: { dryRun: false, adopt: false, quiet: true, check: true, wants: () => false }, stamp: {},
    });
    const at = file => clash.entries.find(e => e.file === file) || {};
    is(at(FILE).bucket === "conflicted" && /^<{7} yours$/m.test(at(FILE).write) && at("AGENTS.md").write === pointer && clash.notices.join().includes("conflict markers"),
        "a clash is marked in the skill's file and reported, and AGENTS.md is left clean", [at(FILE), at("AGENTS.md"), clash.notices]);

    // Prose beside the table edited as well: that conflicts, and the old table is in neither side of it.
    const prose = run({ "AGENTS.md": edited.replace("Read the rules.", "Read our rules.") }, "c1");
    is(prose.agents.bucket === "conflicted" && prose.agents.write.includes("Read our rules.") && !/^\| Stage/m.test(prose.agents.write) && prose.table.write === skill(merged),
        "a conflict over the prose beside the table never brings the old table back", prose);

    // The project rewrote the section its own way and kept the table: all that is left to do is take it out.
    const kept = run({ "AGENTS.md": pointer.replace("Load docs-chain.", `Load docs-chain.\n\n${old}`) }, "c1");
    is(kept.agents.write !== undefined && !/^\| Stage/m.test(kept.agents.write), "a table left as the only difference still goes", kept);

    // Markers from an earlier run cut the table short, so it is not read: the skill arrives whole, and a notice says what to do.
    const marked = run({ "AGENTS.md": agents(old.replace(row("PRD", "prd"), `<<<<<<< yours\n${row("PRD", "our-prd")}=======\n${row("PRD", "prd")}>>>>>>> upstream (new)\n`)) }, "c1");
    is(marked.agents.outcome === "STILL OPEN" && marked.table.write === skill(now) && marked.notices.includes("was not merged in"),
        "a table with open conflict markers is never merged as if it ended there", marked);

    // Arrows spelt another way are not the block's, and must not read as a deleted line of the skill's.
    const respelt = run({ "AGENTS.md": agents(renamed.replace("BRD → PRD → ADR", "BRD -> PRD -> ADR")) }, "c1");
    is(respelt.table.write === skill(merged) && !/^\| Stage/m.test(respelt.agents.write || ""), "a respelt line of arrows costs the skill nothing", respelt);

    const adopted = run({ "AGENTS.md": edited }, "c1", { adopt: true });
    is(adopted.agents.write === pointer && adopted.table.write === skill(now), "--adopt takes the upstream's table over the edits", adopted);

    // Once moved, the table is a file like any other the project may edit: the next update merges it.
    const later = run({ "AGENTS.md": pushed, [FILE]: skill(merged) }, "c2", {}, "c3");
    is(later.table.outcome === "merged" && later.table.write === skill(merged).replace("Steps.", "More steps.") && later.agents.outcome === "unchanged",
        "the next update keeps the project's row and takes the upstream's text", later);
};

// .agents/hooks/tests/tables/skills-fetch.js
// scripts/skills-fetch.js's decisions: which upstream is asked for which skills, and what happens to
// the catalog and the lock once they answer. The CLI is stood in for by the folder it would have
// written, so no row reaches the network.
const fs = require("fs");
const path = require("path");
const fetch = require("../../../../scripts/skills-fetch");
const { withRoot, text } = require("../fixtures");

const entry = (source, more) => ({ source, sourceType: "github", skillPath: "skills/x/SKILL.md", computedHash: "old", ...more });
const lockOf = skills => JSON.stringify({ version: 1, skills }, null, 2) + "\n";

exports.updateAsksEachUpstreamForItsOwn = function updateAsksEachUpstreamForItsOwn(t) {
    const lock = { one: entry("a/x"), two: entry("b/y"), three: entry("a/x"), four: entry("a/x", { ref: "v2" }) };
    const rows = [
        // options, wanted as "source: names", an error to find, why
        [{}, ["a/x: one three", "b/y: two", "a/x#v2: four"], null, "with no source, every skill, a pinned ref kept"],
        [{ source: "b/y" }, ["b/y: two"], null, "a source brings only its own"],
        [{ source: "a/x", names: ["one"] }, ["a/x: one"], null, "a named skill comes alone"],
        [{ source: "a/x", names: ["four"] }, ["a/x#v2: four"], null, "a named skill keeps its pinned ref"],
        [{ source: "a/x", names: ["new"] }, ["a/x: new"], null, "a name the lock lacks is vendored"],
        [{ source: "c/z" }, [], "takes no skill from c/z", "an unknown source needs a name"],
        [{ source: "b/y", names: ["one"] }, [], "one comes from a/x", "a skill never changes upstream by accident"],
        [{ source: "a/x", names: ["mine"], local: ["mine"] }, [], "written for this repository", "the repository's own skill is not overwritten"],
        [{ source: "a/x; rm -rf", names: ["one"] }, [], "one comes from", "a source is never a command"],
        [{ source: "c/z&calc", names: ["new"] }, [], "not a source", "a shell character is refused in a source"],
        [{ source: "a/x", names: ["$(calc)"] }, [], "not a skill name", "and in a name"],
    ];
    for (const [options, wanted, error, why] of rows) {
        const p = fetch.plan(lock, options);
        const got = p.wanted.map(w => `${w.source}: ${w.names.join(" ")}`);
        t.ok(got.join("|") === wanted.join("|") && (error ? p.errors.join("\n").includes(error) : !p.errors.length), `skills update: ${why}`, JSON.stringify(p));
    }
};

exports.updateTakesOnlyWhatChanged = function updateTakesOnlyWhatChanged(t) {
    const catalog = ".agents/catalog/skills";
    const lock = { same: entry("a/x"), changed: entry("a/x"), gone: entry("a/x"), moved: entry("a/x") };
    const fresh = (more = {}) => entry("a/x", { computedHash: "new", ...more });
    withRoot({
        "skills-lock.json": lockOf(lock),
        [`${catalog}/same/SKILL.md`]: "one\r\ntwo\r\n",
        [`${catalog}/changed/SKILL.md`]: "old\n",
        [`${catalog}/changed/dropped.md`]: "old\n",
        [`${catalog}/gone/SKILL.md`]: "kept\n",
        [`${catalog}/moved/SKILL.md`]: "still\n",
        "got/skills-lock.json": lockOf({ same: fresh(), changed: fresh(), added: fresh(), moved: fresh({ skillPath: "new/x/SKILL.md" }) }),
        "got/.agents/skills/same/SKILL.md": "one\ntwo\n",
        "got/.agents/skills/changed/SKILL.md": "new\n",
        "got/.agents/skills/changed/refs/more.md": "new\n",
        "got/.agents/skills/added/SKILL.md": "added\n",
        "got/.agents/skills/moved/SKILL.md": "still\n",
    }, dir => {
        const r = fetch.take(dir, [{ source: "a/x", names: ["same", "changed", "gone", "moved", "added"], dir: path.join(dir, "got") }]);
        const read = f => fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), "utf8") : null;
        const after = JSON.parse(read("skills-lock.json"));
        t.ok(r.updated.join() === "changed,moved" && r.added.join() === "added", "skills update: reports what changed and what is new", JSON.stringify(r));
        t.ok(after.skills.same.computedHash === "old", "skills update: a skill with the same text keeps its lock entry, whatever hash came back", JSON.stringify(after.skills.same));
        t.ok(read(`${catalog}/changed/SKILL.md`) === "new\n" && read(`${catalog}/changed/refs/more.md`) === "new\n" && read(`${catalog}/changed/dropped.md`) === null,
            "skills update: a changed skill is replaced whole, a file its upstream dropped included");
        t.ok(after.skills.moved.skillPath === "new/x/SKILL.md", "skills update: a skill that moved upstream records its new path");
        t.ok(r.missing.map(m => m.name).join() === "gone" && read(`${catalog}/gone/SKILL.md`) === "kept\n" && !!after.skills.gone,
            "skills update: a skill its upstream dropped is reported and kept", JSON.stringify(r.missing));
        t.ok(after.version === 1 && Object.keys(after.skills).join() === "added,changed,gone,moved,same", "skills update: the lock keeps its version and lists a new skill in order", Object.keys(after.skills).join());
    });
};

// What counts as an answer: the CLI's exit code alone does not say.
exports.updateTellsAnAnswerFromAFailure = function updateTellsAnAnswerFromAFailure(t) {
    const rows = [
        // status, output, whether it failed, why
        [0, "Installed 2 skills", false, "a clean run is an answer"],
        [1, "No matching skills found for: gone", false, "an upstream without the skills asked for answered"],
        [1, "No valid skills found. Skills require a SKILL.md", false, "and so did one with no skill left"],
        [0, "Installed 1 skill\nFailed to install 1\nELOOP", true, "a skill found and not installed is a failure, though the CLI exits 0"],
        [1, "", true, "a silent failure still has a reason"],
    ];
    for (const [status, output, failed, why] of rows) {
        const got = fetch.failure({ status, output });
        t.ok(failed ? !!got : got === null, `skills update: ${why}`, JSON.stringify(got));
    }
};

// The CLI redraws its spinner in place, hundreds of frames for one slow clone, and a log keeps them all.
exports.updateSaysWhyAFetchFailed = function updateSaysWhyAFetchFailed(t) {
    const frames = "\x1b[?25l\u2502\n\u25d2  Cloning repository\u2026\x1b[1G\x1b[J\u25d0  Cloning repository\u2026.\x1b[1G\x1b[J".repeat(50);
    const got = fetch.failure({ status: 1, output: `${frames}\u25a0  \x1b[31mFailed to clone repository\x1b[39m\n\u2502\n\u2502  \x1b[2mno such repository\x1b[22m\n` });
    t.ok(got === "Failed to clone repository\nno such repository", "skills update: a failed fetch shows the CLI's words, not its spinner", JSON.stringify(got));
};

#!/usr/bin/env node
// .agents/hooks/chain-skill.js
// Runs before the harness creates a file, and asks for the skill that stage of the chain is written
// with: a PRD with `prd`, an ADR with `grill-with-docs`, a new module with `implement` and
// `codebase-design`. The docs-chain skill's table is where the mapping lives, and this hook reads it
// there rather than keeping a copy, so a project that renames a stage's skill renames it once.
// Only a creation fires it. A file that already exists is being edited, and an edit is work the
// skill has already shaped or work too small to reach for it; asking on every edit would make a
// reminder into a wall, and a hook that fires on everything gets turned off.
// The decision is scripts/chain-skill.js, which reads nothing; this file finds the paths, the
// chain and the transcript, and reports.
// Exit 2 = block, reason on stderr. Exit 0 = allow, with a note when the check could not be made or
// when the stage has a shape rule its skill does not know (a BDD document's `# SC-n` line). On exit
// 0 the note goes to stderr for the user and to stdout as Claude Code's hook JSON for the agent,
// since there nothing but that JSON's additionalContext reaches it from a hook that allows; the JSON
// gives no permission decision, so the harness's own permission flow is untouched. A harness that
// knows no such JSON shows or drops it as it does the stderr line.
// Wire it to the pre-tool-use event of the edit/write tools (.agents/README.md, "Files per AI tool").
const fs = require("fs");
const path = require("path");
const lib = require("./lib");
const docsCheck = require("../../scripts/docs-check");
const repoView = require("../../scripts/repo-view");
const chainSkill = require("../../scripts/chain-skill");

const { root, paths, transcript } = lib.event();

// A file already there is an edit, not a creation.
const creating = paths.filter(p => !fs.existsSync(path.join(root, p)));
if (!creating.length) process.exit(0);

// Which skills only the user can start, from the roster, read when the decision first asks: a skill
// with `disable-model-invocation` is one the agent cannot load however clearly it is told to. A
// roster that cannot be read leaves every skill loadable, which is what the message said before.
const view = repoView.worktree(root);
let userOnlySkills = null;
const userOnly = name => {
    if (!userOnlySkills) {
        try {
            userOnlySkills = new Set(require("../../scripts/skills").readRoster(view).skills
                .filter(s => (s.frontmatter || {})["disable-model-invocation"] === "true").map(s => s.name));
        } catch { userOnlySkills = new Set(); }
    }
    return userOnlySkills.has(name);
};

const { stages } = docsCheck.readChain(view);
const decision = chainSkill.decide(creating, stages, chainSkill.readTranscript(transcript), userOnly);
if (!decision) process.exit(0);

process.stderr.write(decision.message + "\n");
if (decision.verdict === "block") process.exit(2);
process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: decision.message } }) + "\n");
process.exit(0);

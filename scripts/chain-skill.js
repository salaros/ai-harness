// scripts/chain-skill.js
// Which skill writes the file about to be created, and whether this session has it.
// The docs-chain skill's table gives every stage one skill, and a document written without it is a
// document the next stage cannot derive from: a PRD with no `prd` behind it has the shape of a PRD
// and none of its questions answered, and the stage after inherits the gap. The table has said so
// since the chain existed, and an agent mid-task reads past it, so `.agents/hooks/chain-skill.js`
// asks for the skill at the moment the file is created rather than in a paragraph read beforehand.
// The decision is here, and is pure: it takes the paths, the stage table readChain() returns, and
// the session transcript as text, and returns what to do. It reads no files, prints nothing and
// exits nothing, so a case about a chain nobody has is a row rather than a clone.
//   stageFor(rel, stages)              the stage whose folder the path is under, or null
//   used(transcript, skill)            whether the session loaded it
//   decide(files, stages, transcript, userOnly, shapeOf)  the verdict, or null when there is nothing to say
// `transcript` is null when the harness named none, which is not the same as an empty one: a hook
// that cannot read its input fails open, the way every other hook here does.
const fs = require("fs");
const featureFile = require("./feature-file");

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// What the author of a new file in a stage has to know beyond what the stage's skill says, or null
// when the chain adds nothing. One stage has such a thing: a BDD document is held to the shape its
// feature file needs (scripts/feature-file.js), and the skill that writes the stage knows Gherkin and
// not this chain's `# SC-n` line. A test hands decide() a predicate of its own, so a row needs no
// real stage behind it.
const defaultShapeOf = stage => stage.stage === featureFile.STAGE ? featureFile.SHAPE : null;

// The notes an iteration keeps while it runs, `.scratch/<slug>/notes.md` (.scratch/README.md). They
// share the IPLAN's folder and no skill writes them, so a hook that called them the plan would send
// the author to load `create-implementation-plan` for a file that is nothing of the kind.
const NOTES = /^\.scratch\/[^/]+\/notes\.md$/;

// The stage a repo-relative path belongs to: the row whose "Lives in" folder it sits under, the
// most specific where several match, so a `docs/prd/` row wins over a hypothetical `docs/` one.
// The folder itself is not a file in it, and a folder that merely starts with the same letters is
// a different folder. An iteration's notes belong to no stage, whatever folder they sit in.
function stageFor(rel, stages) {
    const file = String(rel).split("\\").join("/").replace(/^\.\//, "");
    if (NOTES.test(file)) return null;
    let best = null;
    for (const s of stages) {
        const dir = String(s.lives || "").replace(/\/*$/, "/");
        if (dir === "/" || !file.startsWith(dir)) continue;
        if (!best || dir.length > String(best.lives).length) best = s;
    }
    return best;
}

// Whether `transcript` shows the skill was loaded: the skill tool naming it, a slash command, or
// the skill's own SKILL.md by path, on either platform's separator.
// Read generously on purpose. A wrong "no" blocks a file from ever being created, which is a wall;
// a wrong "yes" costs a reminder nobody needed. The name is bounded at both ends so that neither
// the folder a stage lives in nor a longer skill name beginning the same way counts as a load.
function used(transcript, skill) {
    if (!transcript) return false;
    const name = esc(skill);
    const marker = new RegExp(
        `"skill"\\s*:\\s*"(?:[\\w.-]+:)?${name}"`          // the skill tool, plugin-qualified or not
        + `|<command-name>[^<]*?/?${name}</command-name>`  // a slash command
        + `|skills[\\\\/]+${name}[\\\\/]+SKILL`            // the skill's own file, read or injected
    );
    return marker.test(transcript);
}

// The whole decision for one write. Returns null when no path is in the chain or nothing is to be
// said, and otherwise { verdict, stage, skills, files, message } with verdict one of:
//   block  a chain file is being created and no skill of its stage was loaded
//   warn   the harness named no transcript, so the hook cannot tell and says so instead
//   note   nothing to block, but a stage being written has a shape rule its skill does not know,
//          so the author hears it now rather than from the edit hook after the file is written
// A stage with a shape rule carries it in every message about it; a block on any file outranks a
// note on another, since the note is for an author who is about to write and the block says not to.
// `userOnly(skill)` says whether a skill is one only the user can start. An agent told to load such
// a skill cannot, and the message that tells it to anyway leaves it to improvise: so a stage whose
// every skill is the user's says what to ask for and what to do meanwhile, and a stage with one the
// agent can load names that one. With no predicate every skill is taken as loadable.
// `shapeOf(stage)` is the shape rule for a stage, or null; the default is the one above.
function decide(files, stages, transcript, userOnly = () => false, shapeOf = defaultShapeOf) {
    let note = null;
    for (const file of files) {
        const stage = stageFor(file, stages);
        if (!stage) continue;
        const shape = shapeOf(stage);
        const skills = stage.skills || [];
        if (!skills.length || (transcript !== null && skills.some(s => used(transcript, s)))) {
            if (shape && !note) note = { verdict: "note", stage, skills, files: [file], message: `chain skill: ${file} is the ${stage.stage} stage. ${shape}` };
            continue;
        }
        const quoted = names => names.map(s => `\`${s}\``).join(" and ");
        const list = quoted(skills);
        const many = skills.length > 1;
        const verdict = transcript === null ? "warn" : "block";
        const userOnlySkills = skills.filter(s => userOnly(s));
        const loadable = skills.filter(s => !userOnly(s));
        const intro = `${file} is the ${stage.stage} stage of the documentation chain, and ${list} ${many ? "are the skills" : "is the skill"} that ${many ? "write" : "writes"} it.\n`;
        const why = `The skill carries the questions that stage has to answer; a file written without it has the right name and not the work.`;
        const load = loadable.length > 1
            ? `Load them first (${loadable.map(s => `/${s}`).join(" then ")}), then create the file.`
            : `Load ${userOnlySkills.length ? quoted(loadable) : "it"} first (/${loadable[0]}), then create the file.`;
        const aside = userOnlySkills.length
            ? ` ${quoted(userOnlySkills)} ${userOnlySkills.length > 1 ? "are" : "is"} the user's to start, so ${userOnlySkills.length > 1 ? "they are" : "it is"} not yours to load.`
            : "";
        const askUser = `Only the user can start ${userOnlySkills.length > 1 ? "them" : "it"}: ask them to run ${userOnlySkills.map(s => `/${s}`).join(" or ")} with what the file is to record.\n`
            + `Until they do, finish what does not depend on the file and leave a #deferred line in TODO.md for what does.`;
        const message = verdict === "warn"
            ? `chain skill: ${file} is the ${stage.stage} stage, which ${list} ${many ? "write" : "writes"}. This harness `
                + `sent no transcript, so whether ${many ? "they are" : "it is"} loaded cannot be checked here -- `
                + (loadable.length
                    ? `load ${userOnlySkills.length ? quoted(loadable) : many ? "them" : "it"} before writing the file.${aside}`
                    : `unless the user already ran it for this file, ask them to.\n${askUser}`)
            : !loadable.length
                ? `${intro}${askUser} The docs-chain skill's table is where that mapping lives.\n${why}`
                : `${intro}${load} The docs-chain skill's table is where that mapping lives.${aside}\n${why}`;
        return { verdict, stage, skills, files: [file], message: shape ? `${message}\n${shape}` : message };
    }
    return note;
}

// The session's transcript as text, or null when the harness named none or it cannot be read. A
// transcript too large to read whole is not read: the check is a courtesy, not worth a stall.
const MAX = 64 * 1024 * 1024;
function readTranscript(file) {
    if (!file) return null;
    try {
        if (fs.statSync(file).size > MAX) return null;
        return fs.readFileSync(file, "utf8");
    } catch { return null; }
}

module.exports = { stageFor, used, decide, readTranscript, NOTES };

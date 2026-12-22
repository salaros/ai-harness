// scripts/feature-file.js
// What one BDD document yields as a feature file, and why it yields none. A document of the BDD
// stage is written to run (ADR-0008): its ```gherkin blocks, in order, make one .feature file for
// the stack's Gherkin runner, and the document stays the record. extract(text, file) returns the
// file's content, the scenario ids it holds, and the problems that stop it being written:
//   no gherkin block; more or fewer than one `Feature:` line across the blocks; a scenario (Scenario,
//   Scenario Outline, Scenario Template, Example) without a `# SC-n` line directly above it, above
//   its tags and at the start of the line, which is what makes SC-n an item docs-check counts and a
//   SPEC cites as BDD-NNNN/SC-n; two scenarios sharing an id; a `# language:` line naming a dialect
//   other than en, since the keywords are English and the prose language goes in the step text.
// Every problem names the file, so a caller prints or collects it as it is. A `# language: en` line
// is kept first, because Gherkin reads it only there. Two callers share the rule so that what the
// pre-commit hook refuses is exactly what would not run: scripts/docs-check.js reports the problems
// for every BDD document of the chain, and scripts/bdd-features.js writes the files. A third,
// scripts/chain-skill.js, hands SHAPE to the author at the moment such a document is created.
// number(text) is the repair for a document written before the rule: the missing `# SC-n` lines,
// which bdd-features.js --number writes back into the documents.
// Not a command: nothing here reads the disk, prints or exits.

// The script that writes the files, named in each one's header so that a stale file can be told
// from a hand-written one in the same folder.
const WRITER = "scripts/bdd-features.js";
const MARK = `by ${WRITER}`;

// The stage this rule holds, by the name the chain table (scripts/chain-table.js) gives it.
// Every caller finds the stage by this name and takes its folder from the table, so
// the folder is written nowhere here.
const STAGE = "BDD";

// The rule in one paragraph, for the author about to write a document of the stage. The skill that
// writes the stage knows Gherkin and not this chain's `# SC-n` line, so a document written from the
// skill alone is refused by the edit hook a moment later and repaired by hand; the chain hook says
// this first instead. It names what extract() refuses and nothing more, so the author and docs-check
// agree on what a document must look like.
const SHAPE = "A BDD document is written to run (ADR-0008): put the scenarios in ```gherkin blocks under one `Feature:`, "
    + "with English keywords and the prose language in the titles and step text, and `# SC-n` on the line directly above "
    + "each scenario (above its tags, at the start of the line), the id a SPEC cites as BDD-NNNN/SC-n. "
    + "docs/agents/chain.md holds the rule and docs-check refuses a document that breaks it; whatever skill writes the "
    + "scenarios, the `# SC-n` line is yours to add.";

// A fenced block opens on three or more backticks or tildes, optionally indented up to three spaces,
// with the language right after; it closes on the same character, at least as many of them, and
// nothing else. That is CommonMark's rule, and it is why a ```gherkin line inside a ```md example is
// not a block of its own.
const OPEN_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^`\s]*)/;
const closeRe = mark => new RegExp(`^ {0,3}${mark[0] === "\`" ? "\`" : "~"}{${mark.length},}[ \\t]*$`);
const FEATURE_RE = /^\s*Feature:/;
const SCENARIO_RE = /^\s*(?:Scenario Outline|Scenario Template|Scenario|Example):/;
const TAG_RE = /^\s*@/;
// docs-check's item rule, for a line that is a Markdown heading or a Gherkin comment alike: `# SC-1`
// at the start of the line, so the id is one a later document can cite.
const SC_RE = /^# (SC-\d+)\b/;
const LANGUAGE_RE = /^\s*#\s*language:\s*(\S*)/i;

// The gherkin blocks of a Markdown document, each as its lines, in document order. A block never
// closed runs to the end of the document, as CommonMark reads it.
function blocks(lines) {
    const out = [];
    let close = null, gherkin = false, current = [];
    for (const line of lines) {
        if (!close) {
            const m = line.match(OPEN_RE);
            if (!m) continue;
            close = closeRe(m[1]); gherkin = m[2].toLowerCase() === "gherkin"; current = [];
            continue;
        }
        if (close.test(line)) { if (gherkin) out.push(current); close = null; continue; }
        current.push(line);
    }
    if (close && gherkin) out.push(current);
    return out;
}

const trimBlank = lines => {
    const out = lines.slice();
    while (out.length && !out[0].trim()) out.shift();
    while (out.length && !out[out.length - 1].trim()) out.pop();
    return out;
};

// One document's feature file, or the reasons there is none. `file` is the document's repo-relative
// path, named in every problem and in the header of the file written.
function extract(text, file) {
    const problems = [];
    const say = msg => problems.push(`${file}: ${msg}`);
    const found = blocks(text.split(/\r?\n/)).map(trimBlank).filter(b => b.length);
    if (!found.length) { say("has no ```gherkin block; a BDD document's scenarios are Gherkin in one (ADR-0008)"); return { feature: null, ids: [], problems }; }
    const body = found.flatMap((b, i) => i ? ["", ...b] : b);

    const language = body.findIndex(l => LANGUAGE_RE.test(l));
    if (language >= 0) {
        const dialect = body[language].match(LANGUAGE_RE)[1];
        if (dialect.toLowerCase() !== "en") say(`"${body[language].trim()}" names a Gherkin dialect; the keywords are English (Feature:, Scenario:, Given, When, Then) and the prose language goes in the titles and step text`);
    }

    const features = body.filter(l => FEATURE_RE.test(l)).length;
    if (features !== 1) say(`holds ${features} \`Feature:\` lines across its gherkin blocks; a feature file is one Feature`);

    const seen = new Map();
    body.forEach((line, i) => {
        if (!SCENARIO_RE.test(line)) return;
        let j = i - 1;
        while (j >= 0 && TAG_RE.test(body[j])) j--;
        const m = j >= 0 ? body[j].match(SC_RE) : null;
        const name = line.trim();
        if (!m) { say(`"${name}" has no \`# SC-n\` line directly above it (above its tags, at the start of the line); node ${WRITER} --number adds the missing ones`); return; }
        if (seen.has(m[1])) say(`${m[1]} names both "${seen.get(m[1])}" and "${name}"`);
        else seen.set(m[1], name);
    });
    if (problems.length) return { feature: null, ids: [...seen.keys()], problems };

    const header = [`# Generated from ${file} ${MARK}. Do not edit: change the document and run it again.`, ""];
    const lines = language < 0 ? [...header, ...body]
        : [body[language], ...header, ...trimBlank([...body.slice(0, language), ...body.slice(language + 1)])];
    return { feature: lines.join("\n") + "\n", ids: [...seen.keys()], problems };
}

// A Markdown heading naming a scenario, `### SC-3: Refund`, outside the gherkin blocks: the id the
// scenario under it already goes by, which number() reuses rather than inventing a second one.
const HEADING_RE = /^#{1,6}\s+(SC-\d+)\b/;
const ANY_HEADING_RE = /^#{1,6}\s/;
// Any SC-n the document holds as an item, wherever it sits, so a new id never takes a used number.
const ANY_SC_RE = /^(?:[-*]\s+|#{1,6}\s+|\*\*|\|\s*)?SC-(\d+)\b/;

// The document with a `# SC-n` line added above every scenario that lacks one, for a document
// written before the rule or by a skill that does not know it. A scenario under a `### SC-n`
// heading whose id no other scenario holds takes that id; any other takes the next number the
// document has not used. The line goes above the scenario's tags, and the document keeps its line
// endings. Returns the text and what was added, and touches nothing else.
function number(text) {
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const lines = text.split(/\r?\n/);
    let max = 0;
    const inGherkin = new Set();
    for (const line of lines) {
        const m = line.match(ANY_SC_RE);
        if (m) max = Math.max(max, Number(m[1]));
    }

    // Walk the fences as blocks() does, noting each scenario line and the heading above its block.
    const scenarios = [];
    let close = null, gherkin = false, heading = null;
    lines.forEach((line, i) => {
        if (!close) {
            const m = line.match(OPEN_RE);
            if (m) { close = closeRe(m[1]); gherkin = m[2].toLowerCase() === "gherkin"; return; }
            if (ANY_HEADING_RE.test(line)) heading = (line.match(HEADING_RE) || [])[1] || null;
            return;
        }
        if (close.test(line)) { close = null; return; }
        if (!gherkin) return;
        const sc = line.match(SC_RE);
        if (sc) inGherkin.add(sc[1]);
        if (SCENARIO_RE.test(line)) scenarios.push({ i, heading });
    });

    const insert = new Map(), added = [];
    for (const { i, heading: under } of scenarios) {
        let j = i - 1;
        while (j >= 0 && TAG_RE.test(lines[j])) j--;
        if (j >= 0 && SC_RE.test(lines[j])) continue;
        const id = under && !inGherkin.has(under) ? under : `SC-${++max}`;
        inGherkin.add(id);
        insert.set(j + 1, id);
        added.push({ id, scenario: lines[i].trim() });
    }
    if (!added.length) return { text, added };
    const out = [];
    lines.forEach((line, i) => { if (insert.has(i)) out.push(`# ${insert.get(i)}`); out.push(line); });
    return { text: out.join(eol), added };
}

module.exports = { extract, number, MARK, WRITER, STAGE, SHAPE };

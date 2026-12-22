// scripts/chain-table.js
// Where the documentation chain's table is, and where it starts and ends in a file. The table lives in
// the `docs-chain` skill, one file an agent loads and the scripts parse, so the stages are written
// once. scripts/docs-check.js reads the rows (readChain); the installer takes the block whole, to carry
// the edits a project made while the table was still in AGENTS.md. Both find it here, because two
// ideas of where the table starts are two tables.
//   FILE            the table's file, as the harness ships it
//   FILES           every path the table may be at, for a caller matching paths rather than reading
//   fileIn(view)    the one this repo reads: the project's own copy of the skill when it keeps one
//   cells(line)     a table line as its trimmed cells
//   headerAt(lines) the index of the table's header line, or -1
//   block(text)     { start, end, text }: the table with the line of arrows above it, or null
//   swap(text, to)  the text with that block replaced
const NAME = "docs-chain";
const FILE = `.agents/catalog/skills/${NAME}/SKILL.md`;
const OWN = `.agents/skills/${NAME}`;
const FILES = [FILE, `${OWN}/SKILL.md`];

// .agents/skills/docs-chain is normally the generated link to the catalog. A folder there instead is
// a shadow (ADR-0009/D-3): it is what every harness loads, so it is what the scripts read as well.
const fileIn = view => view.isFile(FILES[1]) && !(view.lstat(OWN) || {}).link ? FILES[1] : FILE;

const cells = line => line.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
const headerAt = lines => lines.findIndex(l => /^\|/.test(l) && cells(l).includes("Stage") && cells(l).includes("Lives in"));

// The line of arrows (PDD → BRD → …) says the table's order a second time, so a project that dropped
// a stage edited both, and the two travel together. Lines are LF; `text` ends with a newline.
function block(text) {
    const lines = text.split("\n");
    const header = headerAt(lines);
    if (header < 0) return null;
    let end = header;
    while (end < lines.length && /^\|/.test(lines[end])) end++;
    let start = header;
    while (start > 0 && !lines[start - 1].trim()) start--;
    start = start > 0 && lines[start - 1].includes(" → ") ? start - 1 : header;
    return { start, end, text: lines.slice(start, end).join("\n") + "\n" };
}

function swap(text, to) {
    const at = block(text);
    const lines = text.split("\n");
    return [...lines.slice(0, at.start), ...to.replace(/\n$/, "").split("\n"), ...lines.slice(at.end)].join("\n");
}

module.exports = { NAME, FILE, FILES, fileIn, cells, headerAt, block, swap };

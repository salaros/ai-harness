// scripts/skills-fetch.js
// Taking the newest version of vendored skills from their upstreams: what `node scripts/skills.js
// update` does before the roster steps. The skills CLI runs in a scratch folder rather than in the
// checkout, one folder per upstream, and what it wrote there is copied into the catalog. Run in the
// checkout, `npx skills update` writes for every agent harness it knows, a top-level agent/
// included, and `profiles.js apply` then has to guess which folders are the CLI's.
// plan(), failure() and take() are synchronous and never reach the network, so the decision table
// calls them; fetchAll() is the only thing here that runs the CLI. take() works on the disk rather
// than through repo-view and repo-edit, since half of what it reads is a scratch folder and no repo.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const lib = require("./lib");

// Pinned, not @latest: a release that changes where the CLI writes would land here unread. Bump it
// deliberately, and read the diff of the run that follows.
const CLI = "skills@1.5.24";
const LOCK = "skills-lock.json", CATALOG = ".agents/catalog/skills";
const TIMEOUT = 5 * 60 * 1000, PARALLEL = 4;

// npx is a .cmd on Windows, so the CLI goes through a shell, and what goes into that command line
// comes from the lock or the user: only these spellings do.
const NAME = /^[a-z0-9][a-z0-9_-]*$/i, SOURCE = /^[\w][\w.@:/#-]*$/;

// Which skills to ask which upstream for, or why not.
//   { wanted: [{ source, names }], errors }
// With no source, every skill in the lock. With a source, the ones the lock takes from it, or the
// ones named, which may be new to the lock but never belong to another upstream or to this repo.
function plan(lock, { source, names = [], local = [] } = {}) {
    const bySource = new Map(), errors = [];
    const add = (from, name) => bySource.set(from, [...(bySource.get(from) || []), name]);
    const from = e => e.ref ? `${e.source}#${e.ref}` : e.source;
    if (!source) for (const [name, e] of Object.entries(lock)) add(from(e), name);
    else if (!names.length) {
        for (const [name, e] of Object.entries(lock)) if (e.source === source || from(e) === source) add(from(e), name);
        if (!bySource.size) errors.push(`${LOCK} takes no skill from ${source}. To vendor one, name it: node scripts/skills.js update ${source} <skill>`);
    } else for (const name of names) {
        const held = lock[name];
        if (held && held.source !== source && from(held) !== source) errors.push(`${name} comes from ${held.source}, not ${source}`);
        else if (!held && local.includes(name)) errors.push(`${name} was written for this repository; ${LOCK} does not record it`);
        else add(held ? from(held) : source, name);
    }
    for (const [src, list] of bySource) {
        if (!SOURCE.test(src)) errors.push(`not a source the skills CLI can be given: ${src}`);
        for (const n of list) if (!NAME.test(n)) errors.push(`not a skill name: ${n}`);
    }
    return { wanted: errors.length ? [] : [...bySource].map(([src, list]) => ({ source: src, names: list })), errors };
}

// The regular files under a folder, as sorted relative paths. A link is not followed or copied: a
// skill has no use for one, and it could point outside the skill.
function files(dir, at = "") {
    return fs.readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap(e => {
        const rel = at ? `${at}/${e.name}` : e.name;
        return e.isDirectory() ? files(dir, rel) : e.isFile() ? [rel] : [];
    }).sort();
}

// Whether two folders hold the same skill, whatever line endings a checkout gave them. latin1 keeps
// every byte, so a binary file is compared whole.
function same(a, b) {
    if (!fs.existsSync(b)) return false;
    const list = files(a);
    const read = (dir, f) => lib.toLf(fs.readFileSync(path.join(dir, f), "latin1"));
    return list.join("\n") === files(b).join("\n") && list.every(f => read(a, f) === read(b, f));
}

// Copies what was fetched into the catalog and records it in the lock. `fetched` is one entry per
// upstream: { source, names, dir }, dir being the scratch folder the CLI wrote into. The lock keeps
// its order, and an entry changes only with its skill's files or path: computedHash differs between
// two runs that fetched the same bytes (docs/agents/skills.md), and would make every run a change.
// The lock is written before the files: a run cut short leaves skills that differ from their
// upstream, which the next run copies again, rather than a folder the lock does not know.
//   { updated, added, missing: [{ name, source }] }: missing is what the upstream no longer has
function take(root, fetched) {
    const file = path.join(root, LOCK);
    const text = fs.readFileSync(file, "utf8");
    const lock = JSON.parse(text);
    const out = { updated: [], added: [], missing: [] }, copies = [];
    for (const { source, names, dir } of fetched) {
        const at = path.join(dir, LOCK);
        const got = fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, "utf8")).skills || {} : {};
        for (const name of names) {
            const from = path.join(dir, ".agents", "skills", name), to = path.join(root, CATALOG, name);
            if (!got[name] || !fs.existsSync(path.join(from, "SKILL.md"))) { out.missing.push({ name, source }); continue; }
            const held = lock.skills[name];
            const kept = same(from, to);
            if (held && kept && held.skillPath === got[name].skillPath) continue;
            if (!kept) copies.push([from, to]);
            lock.skills[name] = got[name];
            (held ? out.updated : out.added).push(name);
        }
    }
    if (out.added.length) lock.skills = Object.fromEntries(Object.entries(lock.skills).sort(([a], [b]) => a < b ? -1 : 1));
    if (out.updated.length || out.added.length) fs.writeFileSync(file, lib.asFound(JSON.stringify(lock, null, 2) + "\n", lib.isCrlf(text)));
    for (const [from, to] of copies) {
        fs.rmSync(to, { recursive: true, force: true });
        for (const f of files(from)) {
            fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
            fs.copyFileSync(path.join(from, f), path.join(to, f));
        }
    }
    return out;
}

// What the CLI said, without its colours, box drawing and spinner frames: the last few lines, which
// is where it says what went wrong.
const readable = output => output.split(/\r?\n|\r|\x1b\[\d*G/)
    .map(l => l.replace(/\x1b\[[?\d;]*[A-Za-z]/g, "").replace(/^[^\w"'(/]+/, "").trim())
    .filter(l => l && !/^Cloning repository/.test(l)).slice(-8).join("\n");

// Why a CLI run fetched nothing that can be trusted, or null when it answered. The exit code alone
// says neither: the CLI exits 1 when the upstream has none of the skills asked for, which is an
// answer take() reports as missing, and 0 when it found a skill and could not install it.
function failure({ status, output }) {
    if (/Failed to install \d/.test(output)) return readable(output);
    if (status === 0 || /No (matching|valid) skills found/.test(output)) return null;
    return readable(output) || `exit ${status}`;
}

// One CLI run in a scratch folder. autocrlf is off so its clone holds the bytes the upstream
// published, and no credential prompt opens: GitHub asks for a sign-in when a repository is gone.
// The CLI can hang, so it is stopped with its children once the time is up: npx starts the CLI as a
// grandchild, which outlives a plain kill. The run ends there, whoever still holds its output open.
function runCli(args, dir) {
    return new Promise(resolve => {
        const env = { ...process.env, CI: "1", DISABLE_TELEMETRY: "1", GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never",
            GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.autocrlf", GIT_CONFIG_VALUE_0: "false" };
        const win = process.platform === "win32";
        const child = spawn(`npx --yes ${CLI} ${args}`, { cwd: dir, env, shell: true, detached: !win, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
        let output = "";
        for (const s of [child.stdout, child.stderr]) s.on("data", d => { output += d; });
        const timer = setTimeout(() => {
            if (win) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
            else try { process.kill(-child.pid, "SIGKILL"); } catch { /* it just ended */ }
            for (const s of [child.stdout, child.stderr]) s.destroy();
            done(-1, `${output}\nno answer in ${TIMEOUT / 60000} minutes`);
        }, TIMEOUT);
        const done = (status, said) => { clearTimeout(timer); resolve({ status, output: said }); };
        child.on("error", e => done(-1, e.message));
        child.on("close", code => done(code, output));
    });
}

// Every upstream's skills, each upstream in a folder of its own under `scratch`, a few at a time.
// `report` hears of each one as it ends, since a full update runs for minutes.
//   [{ source, names, dir, failed }]: failed is what failure() says of the run
async function fetchAll(wanted, scratch, report) {
    const out = new Array(wanted.length);
    let next = 0;
    const worker = async () => {
        while (next < wanted.length) {
            const i = next++, { source, names } = wanted[i];
            const dir = path.join(scratch, String(i));
            fs.mkdirSync(dir, { recursive: true });
            // One agent, by copy: codex reads .agents/skills, so that folder is all the CLI writes.
            const r = await runCli(`add ${source} --skill ${names.join(" ")} --agent codex --copy -y`, dir);
            out[i] = { source, names, dir, failed: failure(r) };
            report(out[i]);
        }
    };
    // The first run downloads the CLI, which npx does not do safely from several processes at once.
    const first = await runCli("--version", scratch);
    if (first.status !== 0) return wanted.map(w => ({ ...w, dir: scratch, failed: failure(first) }));
    await Promise.all(Array.from({ length: Math.min(PARALLEL, wanted.length) }, worker));
    return out;
}

const scratchDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "skills-update-"));

module.exports = { CLI, plan, take, failure, fetchAll, scratchDir };

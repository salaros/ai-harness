# Harness reference

How the harness is put together: what each file is for, how skills, hooks and agents work, how to wire each AI tool, and what each skill expects to find. The root `README.md` covers installing and using the harness; this file holds the detail.

## Layout

| Path | What it is |
| --- | --- |
| `src/`, `tests/`, `scripts/`, `tools/`, `docs/` | Product code, tests, repo automation, dev utilities and documents. Each folder's README says what belongs in it. |
| `AGENTS.md` | The file every agent reads: layout, skills, where the documentation chain is and the working rules. |
| `CLAUDE.md` | One line, `@AGENTS.md`, because Claude Code reads `CLAUDE.md` instead of `AGENTS.md`. |
| `MEMORY.md` | The project facts, one per line: name, purpose, prose language, requirements, stack, and the issue tracker if there is one. The `project-init` skill writes it. |
| `INTENT.md` | Optional. The product's intent in the [INTENT.md format](https://www.intentdocs.com/intent-md): product, MVP stories with their done-when criteria, and optionally personas, the user journey and later releases. When present, its `## Product` gives the name and purpose `MEMORY.md` would otherwise hold, and `docs-check` requires its `# INTENT.md` title, `## Product` and `## MVP stories`. The harness neither ships nor requires one; `project-init` offers to write it. |
| `GLOSSARY.md`, `CONTEXT.md`, `CONTEXT-MAP.md` | The domain glossary, one entry per term, and beside it what the domain is and where it ends. `domain-modeling` writes both. A `microservices` repo adds `CONTEXT-MAP.md` and one pair per service; see `docs/agents/domain.md`. |
| `TODO.md` | Loose ends: unanswered questions, unverified assumptions and deferred work, in the [todo-md](https://github.com/todo-md/todo-md) format. The `loose-ends` skill writes it. A settled entry is deleted, not ticked. |
| `CODING_STANDARDS.md` | Rules the `code-review` skill applies. Anything a tool enforces stays out of it. |
| `skills-lock.json` | Source, path and hash of every vendored skill, written by `scripts/skills.js update` and `npx skills`. |
| `THIRD-PARTY-NOTICES.md`, `scripts/skill-licences.tsv` | Licence notices for vendored skills. The TSV holds one row per upstream; `node scripts/skills.js notices` regenerates the notice from it. |
| `scripts/profiles.tsv` | When each skill, agent and MCP server is active, as a condition over the facts in `MEMORY.md`. `node scripts/profiles.js plan` prints what this clone's facts select and how many description characters that loads. |
| `.agents/README.md` | This file. |
| `.agents/catalog/skills/` | Every vendored skill, active or not. |
| `.agents/skills/` | Untracked links to the skills the profile selects, which `node scripts/profiles.js apply` makes, beside any skill of the project's own. |
| `.agents/catalog/agents/`, `.agents/routing.md` | Agent definitions, and the route rows several agents share. |
| `.agents/agents/` | Untracked links to the agents the profile selects, which `node scripts/profiles.js apply` makes, beside any agent of the project's own. |
| `.agents/hooks/` | Hook scripts for AI tools. See [Agent hooks](#agent-hooks). |
| `.claude/` | Claude Code wiring: `skills` and `agents` link into `.agents/`, and `settings.json` wires the hooks. |
| `.githooks/`, `scripts/githooks-init.js` | Git hooks and their installer. See [Git hooks](#git-hooks). |
| `docs/agents/` | Configuration the skills read: the issue tracker, triage labels, domain-doc rules and the question tool per harness. |
| `scripts/update-harness.js`, `scripts/harness-files.tsv`, `harness-lock.json` | The installer, the table of what it installs and how, and the receipt naming the upstream commit a repo last took. |
| `.mcp.json`, `opencode.json` | MCP server registrations: Atlassian for Jira, Figma for designs. Both optional. |
| `.editorconfig`, `.gitattributes`, `.gitignore`, `stylecop.json` | Encoding, indentation, line endings, ignored files and analyzer settings. Stack-specific entries stay when they are harmless on other stacks. |
| `.skip-project-init` | Untracked and created by hand. Tells the Git hooks this clone has no project to configure. |
| `workflows/` | Workflow specs written by `loop-me`. |
| `.scratch/` | Committed working files: feature notes, ticket drafts, plans. |

## Skills

A skill is a folder with a `SKILL.md` whose frontmatter carries a `name` and a `description`, plus optional reference files. The [`skills` CLI](https://skills.sh) manages them. Every skill the harness ships is committed in `.agents/catalog/skills/`; `node scripts/profiles.js apply` links the ones `scripts/profiles.tsv` selects for this project's facts into `.agents/skills/`, which every harness reads, and lists the links in a block of `.git/info/exclude` rather than committing them (ADR-0009). The session-start hook reapplies the profile, so a missing link comes back. Commit `skills-lock.json`, `.agents/catalog/skills` and the `.claude/skills` link together.

```bash
node scripts/skills.js update                                # update every vendored skill
node scripts/skills.js update mattpocock/skills              # update one upstream's
node scripts/skills.js update mattpocock/skills wait-what    # update one, or add it
npx skills remove wait-what -y                               # remove one
node scripts/profiles.js apply                               # after running npx skills yourself
node scripts/skills.js relink                                # then this
node scripts/skills.js list                                  # what is installed, and who routes it
```

- **Apply after running the CLI yourself.** `skills.js update` does this step and the next. `npx skills` writes a folder into `.agents/skills/`, over the link if there was one. `apply` collects each folder the lock records into the catalog, over the old version, and links it back, so an update shows as a change under `.agents/catalog/skills/` to review and commit with the lock. A folder the lock does not record is the project's own and stays where it is.
- **Relink after apply.** `.claude/skills` is one link to `.agents/skills`, so Claude Code sees every active skill already. Relink repairs per-skill links in other harness folders and turns the absolute junctions `npx skills` creates on Windows into relative symlinks Git can store.
- **Don't edit a vendored skill.** The next update overwrites it. Fork it under another name, or change it upstream.
- **New upstream, new licence row.** Add a row to `scripts/skill-licences.tsv`, then run `node scripts/skills.js notices`. `node scripts/check-harness.js` fails until you do.
- **New skill, new profile row.** Add a row to `scripts/profiles.tsv` saying when it is active: `always`, or a condition such as `Language = C#` or `Roles = marketing`. The harness tests fail until every skill, agent and MCP server has one.
- **Update now and then.** The lock file stores only a hash, so an upstream going private goes unnoticed. Run `node scripts/skills.js update`, then `node scripts/check-harness.js`, and read the diff before committing. The `skills-update` workflow does this weekly, proposes the result as a pull request, and opens an issue when it fails.
- **A skill needs valid frontmatter.** `node scripts/check-harness.js` fails when a folder under `.agents/catalog/skills` or `.agents/skills` has no `SKILL.md`, a `name` that differs from the folder or breaks the [Agent Skills](https://agentskills.io/specification) rules, or a `description` that is missing or over 1024 characters. A tool silently ignores such a skill.
- **Two kinds of skill.** An agent picks a model-invoked skill by its description. A user-invoked skill (`disable-model-invocation: true`) runs only when you type `/name`.

## Agent hooks

Node scripts in `.agents/hooks/`, one row each; `scripts/check-harness.js` holds this table to the scripts it wires, so a hook with no row or a row with no script fails it. Each reads the tool's JSON payload on stdin and prints a message. Exit `0` means fine; exit `2` blocks the action or sends the message back to the agent.

| Script | Event | What it does |
| --- | --- | --- |
| `session-start.js` | session start | Prints the branch, whether Git hooks are installed, skills missing from disk, whether a glossary (`GLOSSARY.md`, or terms still in `CONTEXT.md`), `docs/adr/` and the issue-tracker config exist, and the notes of any iteration in progress (`.scratch/<slug>/notes.md`). On a GitHub clone with `gh` signed in, it also lists the open pull requests by number, so the agent can offer `pr-sweep`. Last, how to end the session, from the routing row of that name. |
| `guard-command.js` | before a shell command | Blocks force pushes, `git reset --hard`, `git clean -f`, `git branch -D` and recursive deletes of `/`, `~`, `.git` or `*`, and tells the agent to ask you instead. |
| `chain-skill.js` | before a file is created | Asks for the skill that writes that stage of the chain, reading the mapping from the `docs-chain` skill's table: a PRD with `prd`, a SPEC with `spec`, a new module under `src/` with `implement` and `codebase-design`. Only a creation fires it, and only when the session's transcript shows the skill was never loaded. A stage with a shape rule its skill does not know (a BDD document's `# SC-n` line, `docs/agents/chain.md`) has it said on every creation, skill loaded or not; in Claude Code that note reaches the agent through the hook's JSON output. |
| `check-edit.js` | after a file edit | Syntax-checks `*.js`, validates `*.json`, checks the shape of a `GLOSSARY.md`, runs `docs-check.js` after changes to `docs/` or the `docs-chain` skill, runs `check-harness.js` after harness changes, and refuses edits to vendored skills. |

`lib.js` turns whatever a tool sends (Claude Code, Cursor, Copilot, Gemini CLI) into one hook event: the repo root, the edited paths, the command text, and the raw input. A payload in no shape it knows is noted on stderr and never blocks an edit; for the command guard, every string in it counts as the command, so an unfamiliar tool is scanned rather than waved through.

`node .agents/hooks/test.js` runs the fixtures in `.agents/hooks/tests/cases.tsv`, then a decision table per module under `tests/tables/`, then the checks in `tests/self-checks.js` that can only be made from outside a module: a real shell, a real install, this checkout itself. The harness invariants run there too, against this checkout, the same functions a target runs. The full run takes minutes; `--only <text>` runs just the cases and checks whose name contains it, a table's file name included, so `--only tables/todo` proves a change to that module by its table while CI and the pre-push hook run everything. The suite exists only in the upstream repository; an installed repo runs `node scripts/check-harness.js`.

## Git hooks

`node scripts/githooks-init.js` points `core.hooksPath` at `.githooks/` once per clone. Each hook is a short `sh` wrapper around `scripts/githook.js`. `--no-verify` skips any of them.

| Hook | Checks |
| --- | --- |
| `pre-commit` | The project is initialised: `MEMORY.md` exists and holds no `<placeholder>`, with the name and purpose taken from `INTENT.md` when there is one. No staged line opens a merge conflict (`<<<<<<< `). A staged workflow under `.github/workflows/` passes [actionlint](https://github.com/rhysd/actionlint) when it is installed, and gets one notice line when it is not; a workflow GitHub cannot parse runs nothing and tells `gh` nothing. `TODO.md` follows the ledger format. Staged documents, `MEMORY.md` and `INTENT.md` keep the documentation chain intact. The staged files pass the stack's formatter from `scripts/stacks.tsv`, run over those files only: a misformatted staged file blocks the commit and is named, an unstaged one does not, a deletion is not checked, and a commit staging nothing a stack claims gets one notice line. It reports and blocks, never rewrites, and skips a formatter that is not installed or a Husky.NET group with no task. |
| `commit-msg` | The message is a conventional commit: `<type>(<scope>)?!?: <description>`, subject at most 72 characters, at least four words, and a body. A missing issue key is a warning, not an error, and so are a hashed key (`#AB-42`) and a smart-commit command in the subject; none of them warn when `MEMORY.md` records `Issue tracker: none`. |
| `pre-push` | The project is initialised, and the pushed files pass the stack's formatter from `scripts/stacks.tsv`. It reports and blocks, never rewrites, and skips a formatter that is not installed or a Husky.NET group with no task. It stays as the net under commits made with `--no-verify` or by tools that run no hooks, and it is where a whole-project alternative such as a Husky.NET task runs; `pre-commit` tries only the alternatives that take the staged files. |
| `post-merge` | Restores dependencies when a manifest changed: skills, npm, pnpm, yarn, NuGet or uv, as `scripts/stacks.tsv` says. Reapplies the profile (`node scripts/profiles.js apply`) when `MEMORY.md` or `scripts/profiles.tsv` changed. |

## Agents

Agent definitions live in `.agents/catalog/agents/*.md`: frontmatter with `name` and `description`, then the system prompt. `node scripts/profiles.js apply` links the ones the `Roles` fact in `MEMORY.md` names into `.agents/agents/`, which is what the harnesses read; with no answer it links them all. The links are the clone's, listed in a block of `.git/info/exclude` rather than committed, and the session-start hook remakes any that went missing (ADR-0009). An agent of the project's own goes in `.agents/agents/` as a tracked file, and one with a catalog agent's name takes its place. Each agent routes a request to the skills it owns. A route several agents share lives in `.agents/routing.md`; a rule every agent needs lives in `AGENTS.md`.

| Agent | For |
| --- | --- |
| `engineer` | Engineering work bigger than a one-line edit, and the TRD, RFC, ADR, SPEC, TDD, IPLAN and Code stages of the chain |
| `devops` | Containers, CI/CD, Kubernetes, infrastructure as code, rollouts and incidents |
| `product-manager` | Vision, strategy, the roadmap, outcome metrics, and the PDD, BRD and PRD stages of the chain |
| `business-analyst` | Requirements, process design, interface contracts, interviews, and the EARS and BDD stages of the chain |
| `marketing` | Positioning, content, SEO, ads, email, social, sales materials and launches, before the MVP and after |
| `assistant` | Non-technical colleagues |

## Files per AI tool

Only the Claude Code wiring ships in the repository and has been tested. The other rows follow each tool's documentation.

### Claude Code

| Need | File | In repo |
| --- | --- | --- |
| Instructions | `CLAUDE.md` containing `@AGENTS.md` | yes |
| Skills | `.claude/skills`, a symlink to `../.agents/skills` | yes |
| Hooks | `.claude/settings.json`: `SessionStart`, `PreToolUse` (matcher `Bash`), `PostToolUse` (matcher `Edit\|Write\|MultiEdit`), each loading `.agents/hooks/<hook>.js` from the root `git rev-parse --show-toplevel` gives | yes |
| Agents | `.claude/agents`, a symlink to `../.agents/agents` | yes |
| Personal overrides | `.claude/settings.local.json`, ignored by Git | no |

On Windows the symlinks need Developer Mode and `git config --global core.symlinks true`. Without them, `profiles.js apply` links each skill as a junction, which Windows makes without Developer Mode, and failing that writes it as a copy; an agent, a single file, goes straight to a copy. A copy that drifted from the catalog is rewritten on the next apply.

### Other tools

| Tool | Instructions | Skills | Hooks | Agents | MCP |
| --- | --- | --- | --- | --- | --- |
| OpenAI Codex | `AGENTS.md` | `.agents/skills/` | create `.codex/hooks.json` ([docs](https://developers.openai.com/codex/hooks)) | create `.codex/agents/<name>.toml` | `[mcp_servers.atlassian]` in `.codex/config.toml`, then `codex mcp login atlassian` |
| Cursor | `AGENTS.md` | `.agents/skills/` | create `.cursor/hooks.json`: `sessionStart`, `beforeShellExecution`, `afterFileEdit` ([docs](https://cursor.com/docs/agent/hooks)) | copy or link into `.cursor/agents/` | create `.cursor/mcp.json` |
| GitHub Copilot | `AGENTS.md` | `.agents/skills/` | none: the CLI and VS Code read `.claude/settings.json` ([docs](https://docs.github.com/en/copilot/reference/hooks-reference)) | copy into `.github/agents/<name>.agent.md` | create `.vscode/mcp.json` |
| Gemini CLI | point `.gemini/settings.json` at `AGENTS.md` | `.agents/skills/` | `hooks` in `.gemini/settings.json`: `SessionStart`, `BeforeTool`, `AfterTool` ([docs](https://geminicli.com/docs/hooks/)) | copy or link into `.gemini/agents/` | `mcpServers` in `.gemini/settings.json` |
| OpenCode | `AGENTS.md` | `.agents/skills/` | a JS plugin in `.opencode/plugins/` that runs the scripts ([docs](https://opencode.ai/docs/plugins/)) | none | `opencode.json`, in repo |
| Anything else | `AGENTS.md` | load each `SKILL.md` whose description matches | run the scripts on the tool's events: payload on stdin, exit 2 blocks | paste an agent file as the system prompt | the tool's own file |

The hook commands find the scripts with `node -e` asking `git rev-parse --show-toplevel`, not through `$CLAUDE_PROJECT_DIR`. Only Claude Code sets that variable. Copilot reads the same file without setting it and denies a tool whose pre-tool hook errors, so a command built on the variable blocked every shell command there. Each command ends `; exit $LASTEXITCODE`, because PowerShell reports a hook's exit 2 as 1, which VS Code treats as a warning and runs the tool anyway. Bash, WSL2, cmd.exe, Windows PowerShell and PowerShell 7 all run the command as written: bash exits with the last status, and cmd.exe passes the two words to `node -e`, which ignores them. A WSL2 shell on a checkout under `/mnt/c` needs Git to trust it (`git config --global --add safe.directory <path>`), or the root lookup fails and Copilot blocks. VS Code ignores the matchers, so there every hook runs on every tool call, and each script lets through a call it does not handle.

The command text is written once, in `scripts/check-harness.js`, and the harness invariants hold `.claude/settings.json` to it: each script in the table above launched once, on its event, behind its matcher. Nothing read that file back before, so an update that mangled an entry left the session quietly unchecked. A hook or a permission the project added beside ours is left alone. Inside the scripts the root is `lib.root()`'s, the one precedence every entry point follows: `--root=<dir>`, then the project-dir variable a harness sets, then the checkout the file lives in.

Codex sends edits as `apply_patch` commands, which `check-edit.js` does not read yet.

Two MCP servers are registered, both optional: Atlassian for Jira (conventions in `docs/agents/issue-tracker.md`) and Figma at `https://mcp.figma.com/mcp` for the `figma` skills. Authorise only the ones you use. `docs/agents/questions.md` lists the question tool of each harness.

## What each skill expects

Most skills need only `AGENTS.md` and their own folder. The files in `docs/agents/` ship with the harness; skills create everything else when they first need it.

### Issue tracker

A tracker is optional: a project can plan entirely in `docs/` and record `Issue tracker: none`. The harness ships configured for Jira through the Atlassian MCP server:

- `issue-tracker.md` names the MCP tools that create, read, label, link and close issues. Replace `TODO-PROJECT-KEY` with your project key, or let `project-init` do it.
- `triage-labels.md` maps the five triage roles to Jira labels of the same names.
- `domain.md` tells skills to read `GLOSSARY.md`, `CONTEXT.md` and `docs/adr/` first, and gives the two formats a glossary entry is written in.
- `questions.md` names the question tool of each harness.

To switch to GitHub, GitLab or local Markdown, run `/setup-matt-pocock-skills`.

### Per skill

| Skill | Reads | Writes |
| --- | --- | --- |
| `code-review` | `issue-tracker.md`, `CODING_STANDARDS.md`, the originating spec | nothing |
| `pr-sweep` | open pull requests through `gh`, their review comments, what `code-review` reads | fixes on each pull request's branch, the merge |
| `to-tickets` | `issue-tracker.md` | drafts in `.scratch/<feature>/`, then tracker issues |
| `triage` | `issue-tracker.md`, `triage-labels.md`, `.out-of-scope/` | `.out-of-scope/<concept>.md`, labels and comments |
| `grill-with-docs` | the ask being sharpened | nothing of its own: it calls `grilling` and `domain-modeling` |
| `domain-modeling` | `GLOSSARY.md`, `CONTEXT.md`, `docs/adr/` | `GLOSSARY.md`, `CONTEXT.md`, `docs/adr/NNNN-<slug>.md` |
| `brd`, `prd`, `feature-forge`, `bdd-scenarios`, `spec`, `create-implementation-plan` | the document one stage upstream, `GLOSSARY.md` | `docs/<stage>/NNNN-<slug>.md`, or `.scratch/<feature>/` for the plan |
| `docs-check` | the `docs-chain` table, `docs/`, `MEMORY.md`, `INTENT.md` | repairs in place |
| `loose-ends` | `TODO.md` | `TODO.md` |
| `project-init` | your answers, `INTENT.md` if present | `MEMORY.md`, `INTENT.md` if you accept one, the Project section of `README.md`, `issue-tracker.md`, and `CONTEXT-MAP.md` for `microservices` |
| `teach` | the working directory, which is a folder of its own such as `.scratch/learn/<topic>/` and never the repo root | `MISSION.md`, `RESOURCES.md`, `NOTES.md`, a `GLOSSARY.md` of the topic's own and lesson folders |
| `loop-me` | `NOTES.md` | `workflows/<name>.md`, `NOTES.md` |
| `implement`, `tdd`, `prototype` | a spec or tickets, the stack's tooling | code in `src/` and `tests/` |
| `agent-browser` | the `agent-browser` CLI | nothing |

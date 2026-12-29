# Routing

Route rows more than one agent reads. The agents live in `agents/` beside this file, and a row copied into two or three of their tables drifts in two or three directions. Each section below names the agents that read it, and each agent's own file names the sections that apply to it.

What **every** agent needs is not here: it is in `AGENTS.md` ("Working here"), which every session loads whether or not an agent is running. This file holds the middle ground, the rows shared by some agents and not all.

**A row earns its place by carrying what a skill's own `description` cannot.** The harness loads a skill whose description matches the request, so a row that restates the description changes nothing. Four things a description cannot carry:

- a **gate**: the row fires only on what `MEMORY.md`, an ADR or the project's own manifest records.
- an **ordering**: which skill runs first, and what it hands the next one.
- a **boundary**: where this skill stops and the one beside it starts.
- a **hand-off**: the work belongs to another agent.

There is a fifth, and it is not a matter of judgement: a skill whose frontmatter carries `disable-model-invocation: true` runs only when the user types `/name`. The Skill tool refuses it, so a row naming one tells the agent when to ask for it, and a description alone never would. `node scripts/skills.js list` prints which those are; cull nothing without checking it.

**Keep a row under 200 characters.** Length costs more in a table than in prose, because past a line or two the trigger and the skill stop lining up in the reader's eye. Detail that does not fit goes under the table as prose, read once by the agent that got that far.

**The agent's own row wins.** Where an agent's table and a section here cover one trigger, follow the agent's table: that is the specific case and this is the general one.

**Skip a row whose skill is switched off.** A skill in `.agents/catalog/skills/` but not in `.agents/skills/` is one this project's facts turned off (`scripts/profiles.tsv`). Do not load it from the catalog. If the user asks for it, say it is off and which fact would turn it on: `node scripts/profiles.js plan` lists what is off.

## Working the chain

Read by `business-analyst`, `devops`, `engineer` and `product-manager`.

| The ask is… | Skill(s) |
| --- | --- |
| a repo this template has not been configured for yet, with no `MEMORY.md` | `project-init`, before any document |
| an ask, plan or decision that is not yet sharp | `grilling`; `grill-with-docs` where terms and decisions should be recorded as they land, which adds `domain-modeling` |
| a settled plan that needs breaking into work | `to-tickets`, when `MEMORY.md` names a tracker |

Record the interview with `discovery-interviews` under `docs/research/interviews/`: a document derived from a conversation cites that path as its source. Several of them on one question are weighed together with the same skill, under `docs/research/syntheses/`.

Hand `to-tickets` the open `#deferred` entries from `TODO.md` alongside the plan, and delete each entry whose ticket now exists. With no tracker, the drafts it writes under `.scratch/<feature-slug>/issues/` are the work items; say where they are.

## Taking the product to market

Read by `marketing` and `product-manager`.

| The ask is… | Skill(s) |
| --- | --- |
| positioning: who the product is for, the problem it solves, why it beats the alternatives | `product-marketing`, before any other marketing skill, drawing on `INTENT.md`, the PDD and the PRD |
| a launch to plan | `launch`, with `pre-mortem` on the plan and `release-notes` for what ships |

The `product-manager` owns a launch's date and scope, and `marketing` its audience, channels and messages; they plan it together. Positioning is shared the same way: the `product-manager` decides whom the product serves, and `marketing` says it so they listen.

## Building and running code

Read by `devops` and `engineer`.

| The request is… | Skill(s) |
| --- | --- |
| behaviour to build or fix | `tdd`; `implement` when working from a spec or tickets; `ponytail` throughout |
| acceptance scenarios to run or bind, once a BDD document exists | `node scripts/bdd-features.js`, then the stack's Gherkin runner; an unbound step is `tdd`'s red, its definition the green |
| a technical requirement to pin down: performance, availability, security, compatibility, compliance, a constraint; or engineering-driven work with no business or product document behind it | ask the user to type `/trd`, then `docs-check` |
| a technical problem with two or more viable solutions and no obvious winner | ask the user to type `/rfc`, before the ADR and the SPEC; `docs-check` after it |
| a decision hard to reverse, or a design to write down before it is built | ask the user to type `/grill-with-docs` for the ADR and `/spec` for the SPEC; `create-implementation-plan` writes the IPLAN; `docs-check` after each |
| code or tooling being designed or restructured | `codebase-design` for the vocabulary; `improve-codebase-architecture` to scan the whole repo for candidates |
| something over-built, or that works but reads badly | `ponytail-audit` ranks what to delete or replace; `code-simplification` where there is nothing to delete |
| an issue or external PR to classify | `triage` |
| open pull requests to review, fix and merge, once the user has said yes to sweeping them | `pr-sweep`, which runs `code-review` and its own Correctness axis on each |
| "what did we agree to fix later" | `loose-ends` for `TODO.md`, and the deferred-work sweep in `AGENTS.md` for the `TODO`, `FIXME`, `HACK` and `XXX` comments; `ponytail-debt` for the `shortcut:` and older `ponytail:` ones |
| "that did not land" | `wait-what` |
| the end of a session | the deferred-work sweep in `AGENTS.md`, beside what `loose-ends` keeps in `TODO.md`; then ask the user to type `/retro`, which improves this harness, and `/handoff`, which briefs a successor: `retro` and `handoff` run only when typed |

The feature files under `tests/features/` are generated from `docs/bdd/`: change the document and run the extractor again, never the file. Which runner a stack has is the `runner` column of `scripts/stacks.tsv`, `project-init` wires it with `scripts/wire-acceptance.js`, and `docs/agents/chain.md` has the shape a document keeps to be extracted.

An ADR is cross-cutting: write it the moment a decision is forced, whatever stage you are at, and derive it from whatever forced it. So is an RFC, for a decision that needs arguing first; once the user accepts one, each hard-to-reverse choice it settled becomes an ADR citing it.

The deferred-work sweep tiers each comment by its marker and by whether it cites an issue. Run it first at the end of a session, so the retrospective opens on what was actually deferred rather than on what anyone remembers. Reading `retro`'s or `handoff`'s `SKILL.md` to do its work by hand is not running it: ask, through the question tool, and wait.

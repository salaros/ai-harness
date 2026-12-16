---
name: spec
description: Write or revise a SPEC, the technical design document that says how the system satisfies its requirements. Use when the requirements are agreed (whatever requirement documents the project uses, and an accepted RFC or ADRs where a choice was argued) and engineering needs the architecture, data model, interfaces and test strategy written down before an implementation plan. Not for requirements (a TRD), for comparing options (an RFC) or for recording a decision (an ADR).
---

# Technical design (SPEC)

A SPEC answers **how the system satisfies the requirements**: the design engineering builds from. It takes the requirements and scenarios as given and says what components exist, how they talk, what data they keep and how the result will be tested. It argues no options and records no decisions: an argument between designs is an RFC, and a choice that is hard to reverse is an ADR, both written before this and cited here.

It comes after the requirements and any ADRs, and cites backwards only: the requirement documents it satisfies, the ADRs it obeys and the RFC it implements, which must be `Accepted`. An implementation plan later refines its `### D-n` sections into ordered steps.

Before starting, read what the project already has: its document conventions (in `AGENTS.md`, `CLAUDE.md` or a docs guide, if any), its glossary, the ADRs touching the area, and any earlier SPEC under `docs/spec/`, so components keep their names. Where the project defines a document chain, folder layout or checker, follow it over the defaults here.

## Conventions

- The file name gives the document its ID: `docs/spec/0003-<slug>.md` is `SPEC-0003`, and its first heading is `# SPEC-0003: <title>`.
- Anything a later document will refine carries a short ID at the start of its line or heading (`### D-2`, `- R-1:`), and is cited elsewhere as `DOC-ID/ITEM` (`SPEC-0003/D-2`, `TRD-0001/TR-4`).
- `**Derived from:**` names at least one reference: an earlier document's ID, or a source: a URL, a repo-relative path that exists, or `jira:KEY-123`. Citations point backwards only, and every one must resolve.

## Interviewing

Interview in **rounds** until you and the user share one understanding. Map what has to be settled as a tree: every answer opens the questions that hang off it. Each round, ask every question you can ask now without guessing at an answer you have not heard yet: number them, give your recommended answer under each, and word each so "yes" accepts it. Then wait for the answers, which decide the next round; a question that depends on another still open this round waits for a later one.

Facts are yours to find, decisions are the user's. Look up what the repo, its documents or its tools can tell you, with a sub-agent started from a fresh context where the harness has them, before the round that needs it, and never ask the user for something you could look up. Push for the evidence behind each answer, challenge vague ones ("everyone", "a lot", "soon"), and write "unknown" where there is none rather than a guess. The interview is done when no question is left open, every fact is looked up, nothing is silently assumed, and the user confirms you have understood them.

Ask each round through the harness's question tool where it holds the round, with your recommendation as the first choice; otherwise as a numbered list in plain text, and wait for the answers.

## Steps

1. **Collect the inputs.** The requirement documents the project uses (a PRD, a TRD, EARS statements, user stories, BDD scenarios) with their item IDs, every ADR that binds the area, and the RFC whose Resolution chose this design, if there was one. A requirement with no agreed upstream is written first, never assumed. Work on tooling with no product requirement behind it derives from the ADR or the review that raised it. Done when every input has an ID for the `**Derived from:**` line and no requirement the design must meet is missing from it.
2. **Frame the design** by interviewing the user in rounds (see Interviewing): goals as the requirements it satisfies, non-goals as what it leaves for later, the constraints the ADRs and any TRD impose, and the seams where the design meets code that already exists. Done when the user agrees the goals and non-goals.
3. **Draft** `docs/spec/NNNN-<slug>.md`, numbered after the highest existing file, with the template below. Each part of the design a plan will later refine is a `### D-n` section, and each cites the requirements it meets as `DOC-ID/ITEM`. Done when every requirement in the inputs is met by at least one `D-n`, and every `D-n` names what it meets.
4. **Confirm** with the user and fix what they change. A SPEC carries no status line: it is agreed once it is confirmed, and the plan that refines it is the record of that. Done when the user confirms and the project's docs checker passes, if it has one.
5. **Hand off.** The failing tests the test strategy names are written first, and an implementation plan turns the `D-n` sections into ordered steps, citing `SPEC-NNNN/D-n`.

## Template

```md
# SPEC-NNNN: <title>

**Derived from:** <the requirement documents, ADRs and accepted RFC it rests on: TRD-NNNN, ADR-NNNN, RFC-NNNN>

## Goals and non-goals
**Goals:** <the requirements this design satisfies, cited as DOC-ID/ITEM>
**Non-goals:** <what it leaves out, and where that goes>

## Constraints
<What the design must live within: the ADRs it obeys (ADR-NNNN), the TRD targets, the code it must fit.>

## Architecture
<The components, what each owns, and how they connect. A diagram in text where the words would be longer.>

## Design

### D-1 <component or concern>
<What it does, its interface, its data, its failure modes. Satisfies: <DOC-ID/ITEM>.>

### D-2 <...>

## Data model
<Entities, their fields and their lifetimes; what is stored, what is derived, what is migrated.>

## Interfaces
<Between modules, and with the outside: endpoints, messages, files, commands, each with its shape and its errors.>

## Risks
- R-1: <what could make this design fail, how likely, and what is done about it>

## Test strategy
<What is tested first: which requirements each test level covers, what is faked and what runs for real, and how any BDD scenarios map onto tests.>
```

## Quality bar

- Every requirement in the inputs is cited by the `D-n` that meets it, and a `D-n` meeting nothing is cut.
- The design is specific: names, shapes and limits ("a queue of at most 1,000 entries, oldest dropped"), never "an appropriate buffer".
- Decisions are cited, not re-argued: a paragraph weighing two designs belongs in an RFC.
- Non-goals say where the excluded work goes, so scope is narrowed on purpose rather than forgotten.
- Failure modes are written for each `D-n`: what happens when its input is wrong, its dependency is down or its limit is hit.
- The test strategy is concrete enough that writing the first failing test needs no question.

The shape of the sections (goals and non-goals first, behaviour before implementation, acceptance stated so it can be tested) follows `design-doc` from [diskd-ai/design-doc](https://github.com/diskd-ai/design-doc) (MIT). The interviewing method (rounds over a tree of decisions, a recommended answer for each question, facts looked up rather than asked) is adapted from `grilling` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT).

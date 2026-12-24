---
name: spec
description: Write or revise a SPEC, the technical design document that says how the system satisfies its requirements. Use when the requirements are agreed (whatever requirement documents the project uses, and an accepted RFC or ADRs where a choice was argued) and engineering needs the architecture, data model, interfaces and test strategy written down before an implementation plan. Not for requirements (a TRD), for comparing options (an RFC) or for recording a decision (an ADR).
argument-hint: "[what to design, the document it builds on, or SPEC-NNNN to revise]"
disable-model-invocation: true
---

# Technical design (SPEC)

A SPEC answers **how the system satisfies the requirements**: the design engineering builds from. It takes the requirements and scenarios as given and says what components exist, how they talk, what data they keep and how the result will be tested. It argues no options and records no decisions: an argument between designs is an RFC, and a choice that is hard to reverse is an ADR, both written before this and cited here.

It comes after the requirements and any ADRs, and cites the requirement documents it satisfies, the ADRs it obeys and the RFC it implements, which must be `Accepted`. A SPEC built on an RFC that is later superseded moves to the replacement RFC or is itself set to `Superseded by SPEC-NNNN`.

Before starting, read what the project already has: its document conventions (in `AGENTS.md`, `CLAUDE.md` or a docs guide, if any), its glossary, the ADRs touching the area, and any earlier SPEC under `docs/spec/`, so components keep their names. Where the project defines a document chain, folder layout or checker, follow it over the defaults here.

## Conventions

- The file name gives the document its ID: `docs/spec/0003-<slug>.md` is `SPEC-0003`, and its first heading is `# SPEC-0003: <title>`.
- Anything a later document will refine carries a short ID at the start of its line or heading (`### D-2`, `- R-1:`), and is cited elsewhere as `DOC-ID/ITEM` (`SPEC-0003/D-2`, `TRD-0001/TR-4`).
- `**Derived from:**` names at least one reference: an earlier document's ID, or a source: a URL, a repo-relative path that exists, or `jira:KEY-123`. Citations point backwards only, and every one must resolve.

## Interviewing

Interview in **rounds** until you and the user share one understanding. Map what has to be settled as a tree: every answer opens the questions that hang off it. Each round, ask every question you can ask now without guessing at an answer you have not heard yet: number them, give your recommended answer under each, and word each so "yes" accepts it. Then wait for the answers, which decide the next round; a question that depends on another still open this round waits for a later one.

Facts are yours to find, decisions are the user's. Look up what the repo, its documents or its tools can tell you, with a sub-agent started from a fresh context where the harness has them, before the round that needs it. Push for the evidence behind each answer, challenge vague ones ("everyone", "a lot", "soon"), and write "unknown" where there is none rather than a guess. The interview is done when no question is left open, every fact is looked up, nothing is silently assumed, and the user confirms you have understood them.

Ask each round through the harness's question tool where it holds the round, with your recommendation as the first choice; otherwise as a numbered list in plain text.

## Steps

1. **Collect the inputs.** The requirement documents the project uses (a PRD, a TRD, EARS statements, user stories, BDD scenarios) with their item IDs, every ADR that binds the area, and the RFC whose Resolution chose this design, if there was one. A requirement with no agreed upstream is written first, never assumed. Work on tooling with no product requirement behind it derives from the ADR or the review that raised it. Done when every input has an ID for the `**Derived from:**` line and no requirement the design must meet is missing from it.
2. **Frame the design** by interviewing the user in rounds (see Interviewing): goals as the requirements it satisfies, non-goals as what it leaves for later, the constraints the ADRs and any TRD impose, and the seams where the design meets code that already exists. Done when the user agrees the goals and non-goals.
3. **Draft** `docs/spec/NNNN-<slug>.md`, numbered after the highest existing file, with the template (see Template). Each part of the design a plan will later refine is a `### D-n` section, and each cites the requirements it meets as `DOC-ID/ITEM`. Done when every requirement in the inputs is met by at least one `D-n`, and every `D-n` names what it meets.
4. **Confirm** with the user, and set `Status` to `Agreed` once they say the design is agreed. Done when the status is set and the project's docs checker passes, if it has one.
5. **Hand off.** Tell the user what comes next: the failing tests the test strategy names are written first, then an implementation plan turns the `D-n` sections into ordered steps, citing `SPEC-NNNN/D-n`. Done when your reply names both.

## Template

The SPEC template is [TEMPLATE.md](TEMPLATE.md), beside this file. Read it before you write the document, and keep its headings.

## Quality bar

- The design is specific: names, shapes and limits ("a queue of at most 1,000 entries, oldest dropped"), never "an appropriate buffer".
- Non-goals say where the excluded work goes, so scope is narrowed on purpose rather than forgotten.
- Failure modes are written for each `D-n`: what happens when its input is wrong, its dependency is down or its limit is hit.
- The test strategy is concrete enough that writing the first failing test needs no question.

The shape of the sections (goals and non-goals first, behaviour before implementation, acceptance stated so it can be tested) follows `design-doc` from [diskd-ai/design-doc](https://github.com/diskd-ai/design-doc) (MIT). The interviewing method (rounds over a tree of decisions, a recommended answer for each question, facts looked up rather than asked) is adapted from `grilling` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT).

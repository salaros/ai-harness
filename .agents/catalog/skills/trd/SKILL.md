---
name: trd
description: Write or revise a Technical Requirements Document (TRD), the home for non-functional requirements and technical constraints. Use when requirements are about performance, availability, security, compatibility, compliance, limits or operability rather than behaviour; when a PRD's quality goals need measurable targets; or when engineering-driven work (a migration, an upgrade, a hardening pass) needs requirements and has no business or product document to start from.
---

# Technical Requirements Document

The TRD answers **what the system must satisfy**, technically: each requirement a measurable target, a constraint the design must live within, or an obligation it must meet. It holds no design, so "p95 under 200 ms" belongs here and "put a cache in front of the API" belongs in an RFC or the SPEC.

It usually refines a PRD, but it is an entry stage: it may derive from a source alone even when earlier documents exist, because engineering-driven work has no BRD or PRD behind it.

Before starting, read what the project already has: its document conventions (in `AGENTS.md`, `CLAUDE.md` or a docs guide, if any), its glossary, and any earlier documents under `docs/trd/`, so numbering and vocabulary stay consistent. Where the project defines a document chain, folder layout or checker, follow it over the defaults here.

## Conventions

- The file name gives the document its ID: `docs/trd/0003-<slug>.md` is `TRD-0003`, and its first heading is `# TRD-0003: <title>`.
- Anything a later document will refine carries a short ID at the start of its line or row (`TR-2`), and is cited elsewhere as `DOC-ID/ITEM` (`TRD-0003/TR-2`, `PRD-0002/NFR-1`).
- `**Derived from:**` names at least one reference: an earlier document's ID, or a source: a URL, a repo-relative path that exists, or `jira:KEY-123`. Citations point backwards only, and every one must resolve.

## Interviewing

Interview in **rounds** until you and the user share one understanding. Map what has to be settled as a tree: every answer opens the questions that hang off it. Each round, ask every question you can ask now without guessing at an answer you have not heard yet: number them, give your recommended answer under each, and word each so "yes" accepts it. Then wait for the answers, which decide the next round; a question that depends on another still open this round waits for a later one.

Facts are yours to find, decisions are the user's. Look up what the repo, its documents or its tools can tell you, with a sub-agent started from a fresh context where the harness has them, before the round that needs it, and never ask the user for something you could look up. Push for the evidence behind each answer, challenge vague ones ("everyone", "a lot", "soon"), and write "unknown" where there is none rather than a guess. The interview is done when no question is left open, every fact is looked up, nothing is silently assumed, and the user confirms you have understood them.

Ask each round through the harness's question tool where it holds the round, with your recommendation as the first choice; otherwise as a numbered list in plain text, and wait for the answers.

## Steps

1. **Find what it refines.** A PRD's `NFR-n` lines are quality goals in the user's words ("search feels instant"); each becomes one or more `TR-n` with a number. With no PRD behind the work, the source is whatever forced it: an incident, a vendor's end-of-life notice, an audit finding, an architecture review. Done when every input has a reference you can put on the `**Derived from:**` line.
2. **Interview** the user in rounds (see Interviewing), walking the categories below: for each, does anything apply, what is the target, how is it measured, what happens when it is missed. Challenge vague targets ("fast", "secure", "scalable"). Done when every category is either filled or marked not applicable with a reason.
3. **Draft** `docs/trd/NNNN-<slug>.md`, numbered after the highest existing file, with the template below. Done when every `TR-n` has a target, a measurement and a priority.
4. **Confirm** with the user, fix what they change, and set `Status` to agreed. Done when the project's docs checker passes, if it has one.
5. **Hand off**: the next requirements stage (such as EARS "shall" statements, if the project writes them) or the SPEC cites the `TR-n` items as `TRD-NNNN/TR-n`. A requirement with more than one viable way to meet it is a candidate for an RFC.

## Categories

The ISO/IEC 25010 quality characteristics, plus the constraints that are not qualities:

- **Performance efficiency**: latency, throughput, resource use, capacity.
- **Reliability**: availability, fault tolerance, recoverability (RPO, RTO), durability.
- **Security**: authentication, authorisation, confidentiality, integrity, audit, secrets.
- **Compatibility**: platforms, browsers, runtimes, versions, interoperability, data formats.
- **Maintainability and portability**: supported environments, upgrade paths, deployability.
- **Usability and accessibility**, where it is technical: WCAG level, locales, offline use.
- **Operability**: logging, metrics, tracing, alerting, runbooks.
- **Constraints**: mandated technology, hosting, budget, licences, data residency.
- **Compliance**: regulation or standard, with the clause that applies.

## Template

```md
# TRD-NNNN: <Title>

**Status:** draft | agreed | superseded by TRD-NNNN
**Derived from:** <PRD-NNNN, or the source that forced the work: a URL, a path, jira:KEY-123>

## Context
<One paragraph: what system or change this constrains, and why these requirements now.>

## Requirements
| ID | Category | Requirement | Target | Measured by | Priority | Refines |
| --- | --- | --- | --- | --- | --- | --- |
| TR-1 | Performance | Search responds under load | p95 < 200 ms at 50 rps | k6 run in CI against staging | must | PRD-NNNN/NFR-2 |

## Constraints
- TR-10: <A constraint the design must live within, and who imposed it>

## Not applicable
- <Category>: <why nothing applies>

## Open questions
- <What nobody could answer yet, and who can>
```

## Quality bar

- Every `TR-n` is falsifiable: a number, a named standard, or a list someone can check. "Fast", "secure" and "scalable" are goals, not requirements.
- Every target says how it is measured and where, so a test can pin it.
- A requirement refining a PRD cites `PRD-NNNN/NFR-n` in its row; one with no PRD behind it names its source in `Refines` instead.
- No design: a TR says what must hold, never which component makes it hold.

The interviewing method (rounds over a tree of decisions, a recommended answer for each question, facts looked up rather than asked) is adapted from `grilling` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT).

---
name: brd
description: Write or revise a Business Requirements Document (BRD), the business case for a project or feature. Use when a project or feature starts from a business need, when someone asks why we are building something or what success looks like for the business, after a product discovery (PDD) says Go, or before a PRD exists.
---

# Business Requirements Document

The BRD answers **why**: the business justification, the strategic goal it serves, and how the business will know it worked. It is where a documentation chain starts when the need is settled; the PRD is derived from it, so anything vague here is paid for at every later stage. When the need was still in question, a PDD came first and decided it was worth pursuing: the BRD then cites that PDD, and only one whose status is `Go`. With no PDD, it is an entry stage and starts from a source. It contains no solution: no features, screens, or technology.

Before starting, read what the project already has: its document conventions (in `AGENTS.md`, `CLAUDE.md` or a docs guide, if any), its glossary, any earlier documents under `docs/brd/`, so numbering and vocabulary stay consistent, and the PDD this refines, if there is one. Where the project defines a document chain, folder layout or checker, follow it over the defaults here.

## Conventions

- The file name gives the document its ID: `docs/brd/0003-<slug>.md` is `BRD-0003`, and its first heading is `# BRD-0003: <title>`.
- Anything a later document will refine carries a short ID at the start of its line (`- BR-2: …`), and is cited elsewhere as `DOC-ID/ITEM` (`BRD-0003/BR-2`, `PDD-0001/OUT-1`).
- `**Derived from:**` names at least one reference: an earlier document's ID, or a source: a URL, a repo-relative path that exists, or `jira:KEY-123`. Citations point backwards only, and every one must resolve.

## Interviewing

Interview in **rounds** until you and the user share one understanding. Map what has to be settled as a tree: every answer opens the questions that hang off it. Each round, ask every question you can ask now without guessing at an answer you have not heard yet: number them, give your recommended answer under each, and word each so "yes" accepts it. Then wait for the answers, which decide the next round; a question that depends on another still open this round waits for a later one.

Facts are yours to find, decisions are the user's. Look up what the repo, its documents or its tools can tell you, with a sub-agent started from a fresh context where the harness has them, before the round that needs it, and never ask the user for something you could look up. Push for the evidence behind each answer, challenge vague ones ("everyone", "a lot", "soon"), and write "unknown" where there is none rather than a guess. The interview is done when no question is left open, every fact is looked up, nothing is silently assumed, and the user confirms you have understood them.

Ask each round through the harness's question tool where it holds the round, with your recommendation as the first choice; otherwise as a numbered list in plain text, and wait for the answers.

## Steps

1. **Interview** the user on the business need, in rounds (see Interviewing): who is asking, what pain or opportunity, what changes for the business when it is solved, how that change will be measured, what is explicitly out of scope, who has to agree. Done when every section below can be filled with a specific sentence, not a placeholder.
2. **Record the interview** as `docs/research/interviews/YYYY-MM-DD-<slug>.md`, dated by the conversation, with the record template below, since that file is the source this BRD derives from. Keep answers in the participant's own words where the words carry meaning, and mark a question nobody asked or answered as such rather than inferring an answer. Leave out anything the participant asked to keep off the record. If the project already keeps interview records in another place or shape, follow it. Done when the user confirms the record says what was said.
3. **Draft** the document at `docs/brd/NNNN-<slug>.md`, numbered after the highest existing file, using the BRD template below. Done when every success factor is measurable and every business requirement is traceable to one of them.
4. **Confirm** with the user, section by section, and fix what they change. Done when they say the document is agreed; then record that in `Status`.
5. **Point the project at it.** If the project keeps a pointer to where its requirements live (a `MEMORY.md`, its README or a docs index), replace the old source there with this BRD's ID, so the chain, not the source, is the entry point from here on. Done when the pointer names this BRD, or the project has none, and the project's docs checker passes, if it has one.
6. **Hand off**: the next document is a PRD derived from this BRD, citing its `BR-n` items.

## Interview record template

```md
# Interview: <topic>

**Kind:** stakeholder
**Date:** YYYY-MM-DD
**Participant:** <name or label>, <role>
**Interviewer:** <who asked>
**Record:** <transcript | notes taken during the call | reconstructed from memory>

## Questions and answers

1. **<Question>** <One to three lines of answer, with "their key phrases" verbatim.>
2. **<Question>** Not asked.
3. **<Question>** Asked, no real answer: <dodged | did not know | ran out of time>.
```

## BRD template

```md
# BRD-NNNN: <Title>

**Status:** draft | agreed | superseded by BRD-NNNN
**Owner:** <business owner>
**Derived from:** <PDD-NNNN if discovery came first, and the source: docs/research/interviews/<file>.md, a URL, or jira:KEY-123>

## Overview
<One paragraph: the business situation and the opportunity or problem.>

## Objectives
- <Strategic goal this serves, in the business's own words>

## Success factors
- SF-1: <Measurable outcome, with a number and a date>

## Scope
**In:** <business capabilities covered>
**Out:** <explicitly excluded, so the PRD does not drift into it>

## Stakeholders
| Who | Role | Needs |
| --- | --- | --- |

## Business requirements
- BR-1 (SF-1): <What the business needs, stated as an outcome, not a feature>

## Assumptions and constraints
- <Budget, timeline, regulation, dependencies on other work>
```

## Quality bar

- `**Derived from:**` names a real source, never "none": a repo-relative path that exists, a URL, or a Jira key. A BRD that came out of a conversation cites the interview file, so the reasoning behind it survives the session.
- Every requirement says what the business needs, never how the product does it. "Customers can settle an invoice without calling support" belongs here; "add a Pay Now button" belongs in the PRD.
- Every success factor has a number, a baseline where one exists, and a date. A BRD behind a PDD turns each of its `OUT-n` outcomes into a success factor citing `PDD-NNNN/OUT-n`.
- The Out-of-scope list is as long as the In list; silence there is where later stages go wrong.

The interviewing method (rounds over a tree of decisions, a recommended answer for each question, facts looked up rather than asked) is adapted from `grilling` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT).

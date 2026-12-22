---
name: docs-chain
description: Route a piece of work to its document in the chain from PDD to code, and to the skill that writes it. Use before writing or editing any PDD, BRD, PRD, TRD, EARS, BDD, RFC, ADR, SPEC, implementation plan or test for a requirement, and when asked which document comes next.
---

# The documentation chain

Business requirements become code through one chain, each stage refining the one before it and written with one skill:

PDD → BRD → PRD → TRD → EARS → BDD → RFC → ADR → SPEC → TDD → IPLAN → Code

| Stage | Answers | Lives in | Cites | Status | Skill |
| --- | --- | --- | --- | --- | --- |
| PDD | whether the opportunity is worth pursuing at all | `docs/pdd/` | backwards or source | Draft, **Go**, No-go, Parked | `pdd` |
| BRD | why the business wants it, and how it will know it worked | `docs/brd/` | backwards or source | | `brd` |
| PRD | what the product does for whom | `docs/prd/` | backwards | | `prd` |
| TRD | what the system must satisfy technically, each requirement measurable | `docs/trd/` | backwards or source | | `trd` |
| EARS | each requirement as one testable "shall" statement | `docs/ears/` | backwards | | `feature-forge` |
| BDD | behaviour as Given/When/Then scenarios | `docs/bdd/` | backwards | | `bdd-scenarios` |
| RFC | how to solve a technical problem, argued out between options | `docs/rfc/` | any | Draft, Open, **Accepted**, Rejected, Withdrawn, Superseded | `rfc` |
| ADR | decisions that are hard to reverse | `docs/adr/` | any | | `grill-with-docs` |
| SPEC | the technical design that satisfies the requirements | `docs/spec/` | backwards | | `spec` |
| TDD | the failing tests that pin the behaviour | `tests/` | | | `tdd` |
| IPLAN | ordered implementation steps | `.scratch/` | | | `create-implementation-plan`; `to-tickets` publishes it to the issue tracker, if any |
| Code | | `src/` | | | `implement`, `codebase-design` |

This table is the only list of stages, folders and skills: `scripts/docs-check.js`, the hooks and the docs site parse it from this file. A project may edit it, and an update merges the edits.

## Steps

1. **Find the stage** whose `Answers` cell is the question at hand. When several fit, take the earliest one still unanswered: a stage starts only from the agreed document of the stage before it.
2. **Read `docs/agents/chain.md`** before writing: document IDs, the `**Derived from:**` line every document carries, what counts as a source, which stages a prototype skips.
3. **Load the stage's skill** from the `Skill` cell and write the document with it, in the `Lives in` folder. A skill with `disable-model-invocation: true` in its frontmatter is the user's to start: ask them to type `/<skill>` with what the document is to settle, and finish what does not depend on it meanwhile.
4. **Run `node scripts/docs-check.js`** and repair what it reports with the `docs-check` skill. Done when it prints "no problems"; the `pre-commit` hook blocks a commit that breaks the chain.

The chain skills vendored from salaros/skills are written to stand alone, so each hands off by naming the next document rather than a skill: come back to the table for the skill that writes it.

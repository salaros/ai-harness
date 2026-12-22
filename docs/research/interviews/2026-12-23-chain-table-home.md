# Interview: a home for the chain table

**Kind:** stakeholder
**Date:** 2026-12-23
**Participant:** Yaroslav Zhmayev, maintainer of the harness
**Interviewer:** Claude, through the question tool, in one round
**Context:** the harness installs into repositories that already have an `AGENTS.md`, and the documentation chain's table took a fifth of the one it brings. The maintainer asked whether the chain could become a local routing skill, and whether the table must sit in `AGENTS.md` at all. A skill is not guaranteed to load, because an agent picks it by description, so a pointer in `AGENTS.md` and the `chain-skill.js` hook stay whatever the answers.
**Record:** transcript of the session

## Questions and answers

1. **Which file holds the table?** The `SKILL.md` of a new catalog skill, `docs-chain`, written here like `docs-check`. A `CHAIN.md` beside it, which costs a second read an agent can skip, and `docs/agents/chain.md`, which would leave the skill a pointer, were turned down.
2. **May a project still customise the table, given that an update overwrites catalog skills?** Yes, by a three-way merge: the file gets a row of its own in `scripts/harness-files.tsv`. Customising only through a full shadow copy, and a fixed table, were turned down.
3. **What ends up in an `AGENTS.md` the repository already had?** What does today, less the table: the harness's copy with the project's text appended under `## This project`. Putting the project's text first with the harness in a marked block, and leaving only a pointer there, were turned down. The rest of `AGENTS.md` stays where it is.
4. **What happens to a table a project had edited in `AGENTS.md`?** The installer merges the edits into the new file and takes the table out of `AGENTS.md`. Readers falling back to `AGENTS.md`, which would leave the table two homes for good, and a conflict settled by hand, were turned down.

## Also heard

- Nothing was said about a project's own `.agents/skills/docs-chain/`. ADR-0009/D-3 already has a project's entry shadow the catalog's, so the scripts read the shadow where there is one.

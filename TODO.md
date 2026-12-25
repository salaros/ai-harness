# TODO

- [ ] The docs portal renders and links the root GLOSSARY.md only; a glossary beside each context's CONTEXT.md in a multi-context repo is checked by the hooks but has no page and no links #deferred (tools/docs-site/glossary.mjs)
- [ ] `node scripts/skills.js install` rewrites skills-lock.json with new hashes, so the post-merge hook leaves the lock modified #question (scripts/skills.js)
- [ ] npx skills experimental_install fails to restore retro: its lock entry points at skills/in-progress/retro/SKILL.md, which mattpocock/skills seems to have moved #deferred (skills-lock.json)
- [ ] Should C-4 say that a project's edits to vendored skills are overwritten by an update, since no option keeps them? #question (docs/rfc/0001-skills-follow-the-project-profile.md)
- [ ] Should the skill-budget target count user-level plugins too, making C-8 a must? #question (docs/rfc/0001-skills-follow-the-project-profile.md)
- [ ] `profiles.js apply` throws away what `npx skills add` wrote when the clone has no generated skill links yet, as in a fresh worktree: it links the catalog over the folder instead of collecting it #deferred (scripts/profiles.js:209)
- [ ] An ADR recording that the description cap rose from RFC-0001/C-1's 14,300 to 21,000 for the official .NET skills, to open with /grill-with-docs #deferred (docs/spec/0004-skills-follow-the-project-profile.md)
- [ ] An ADR recording that the chain table lives in the `docs-chain` skill, merged on update, to open with /grill-with-docs #deferred (docs/research/interviews/2026-12-23-chain-table-home.md)
- [ ] Drop the `svgo` override of css-select and css-what once an svgo release asks for css-select 7 and css-what 8 itself; 4.1.0, the latest, does not #deferred (tools/docs-site/package.json)
- [ ] `vertical-slice` is gone from codewithmukesh/dotnet-claude-kit, so updates keep the old copy: keep it, find a replacement or drop it? #question (skills-lock.json)

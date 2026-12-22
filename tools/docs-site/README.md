# Docs site

A browsable portal over the documentation chain, built with [Astro Starlight](https://starlight.astro.build/). It reads `docs/` at the repo root **live**: nothing is copied, synced or generated into this folder, and the documents stay the single source of truth.

**This tool is optional.** The chain works without it: the documents are Markdown, `node scripts/docs-check.js` validates them, and `to-tickets` publishes the plan to Jira. Nothing outside this folder depends on it, so a project that does not want a local site can delete `tools/docs-site/` and lose nothing else. The harness suite notices and skips its check; `readChain()` in `scripts/docs-check.js`, which this tool builds on, belongs to the validator and stays.

## Running it

From this folder:

```bash
npm install
npm run dev
```

From the repo root, without changing directory:

```bash
npm --prefix tools/docs-site run dev
```

| Script | Does |
| --- | --- |
| `npm run dev` | Dev server at `http://localhost:4321`, reloading when a document changes |
| `npm run build` | Static site into `dist/` |
| `npm run preview` | Serves the last build |
| `npm run chain` | Prints what the portal will render, one line per stage; no Astro needed |

## How it works

`src/content.config.mjs` gives Starlight a custom loader instead of its default `docsLoader()`, which only reads `src/content/docs/`. The loader reads `docs/<stage>/*.md` directly, turns each document into a page in memory, and hands it to Starlight. `dist/` and `.astro/` are the only gitignored paths, because they are the only things written.

The pipeline is not restated here. `chain.mjs` calls `readChain()` in `scripts/docs-check.js`, the one parser of the stage table in the `docs-chain` skill, so stage order, folders and each stage's question all come from that table. Add a stage row there and the sidebar and overview follow.

Starlight needs a frontmatter `title` on every page and the chain's documents have none, which is the reason for the custom loader: the title comes from the `# ID: Title` heading the chain already requires. The loader also applies the chain's other conventions:

- an item ID starting a line (`BR-2`, `FR-3`, `AC-1`, `D-1`) becomes a link target on that page, including inside tables;
- a citation, `DOC-ID` or `DOC-ID/ITEM`, becomes a link to that document, or to that item in it;
- fenced code is left exactly as written, so an ID inside an example stays plain text. A scenario ID inside a `gherkin` fence (`# SC-1`, the form `scripts/feature-file.js` writes) stays as written too, but its link target is written on the line before the fence, so a citation of `BDD-0001/SC-1` lands at the top of the feature file rather than at the top of the page;
- the overview page is built from the chain table, so it shows the whole pipeline including `TDD`, `IPLAN` and `Code`, which are not documents;
- the SRS page, `/srs/`, is the Software Requirements Specification a client asks for: the PRD, TRD and EARS documents rendered under the IEEE 29148-2018 outline, in that outline's order, with the BDD documents linked under Verification. It is a view and not a stage, so nothing is written to `docs/` and `docs-check` has nothing to validate; `srs.mjs` builds it, and SPEC-0002 is its design;
- the glossary page, `/glossary/`, lists every term in the root `GLOSSARY.md` in alphabetical order, in whichever of the two formats the file is written (`docs/agents/domain.md` has both), with its aliases and the words it avoids. A repo with no glossary gets no page and no sidebar entry;
- a term the glossary defines, or one of its aliases, becomes a link to its entry where a document first mentions it, in any case. Headings, the `**Derived from:**` line, code, existing links, URLs, paths and file names are left alone, so `invoice.js` is never the term Invoice. `glossary.mjs` builds both, from the model `scripts/check-glossary.js` reads, and SPEC-0003 is its design.

A citation that does not resolve is left as plain text rather than linked to a page that does not exist. `node scripts/docs-check.js` is what reports those; this tool only renders.

## Notes

- `docs/` and the glossary sit outside the Astro project, so the loader adds them to the dev watcher explicitly. Editing a document and adding a new one were both picked up without a restart.
- Every build logs `The collection "i18n" does not exist or is empty`. The portal is single-language, and declaring an empty `i18n` collection produces two warnings instead of one, so the warning stays.
- The sitemap integration warns that `site` is unset, and it stays unset here: this portal is read locally, so there is no URL to give it and no sitemap worth building. A repo that deploys its documentation sets `site` in `astro.config.mjs` to the URL it deploys to, and the warning goes with it.
- Links are root-absolute (`/prd/0001-x/`). Deploying under a path prefix needs `base` in `astro.config.mjs` and a matching prefix in `chain.mjs` and `glossary.mjs`.

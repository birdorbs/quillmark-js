# quillmark-js

The JavaScript packages for [Quillmark](https://github.com/birdorbs/quillmark), downstream of its `quillmark` artifact. Documentation lives at [quillmark.dev](https://quillmark.dev/), and the playground at [play.quillmark.dev](https://play.quillmark.dev/). Quillmark is maintained by [birdorbs](https://birdorbs.com/).

Have a Typst project? [quillmark](packages/cli) turns it into an editable Word file, with Node 22 and nothing else installed. Run these in its directory:

```sh
npx quillmark adopt main.typ
npx quillmark render -f docx
```

`adopt` makes the project a quill where it stands, and `render` writes it to `out/<name>.docx` through Typst's own layout, so templates, show rules and packages carry; it prints a warning for anything Word gets only as a picture or as fixed text. [Adopting a Typst project](packages/cli/README.md#adopting-a-typst-project) says what `adopt` lays, and [Word](https://quillmark.dev/quills/typst-backend/#word) what carries over. Word files that come out wrong are wanted: [send them](https://github.com/birdorbs/quillmark/discussions/2651).

| Package                                   |                                                                                                                   |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| [`@quillmark/svelte`](packages/svelte)    | Editing and live-preview surfaces over a session, and the workspace that joins them.                              |
| [`@quillmark/quiver`](packages/quiver)    | Collections of quills, resolved and loaded.                                                                       |
| [`@quillmark/fonts`](packages/fonts)      | The font suite every client hands its engine, so a family a document names sets the same way everywhere.          |
| [`@quillmark/collab`](packages/collab)    | Live editing: a `Document` bound to a shared Yjs state, and the session log its clients merge through.            |
| [`quillmark`](packages/cli)               | The quill author's toolchain: one bin over start, gate, look at, pack, build and preview, and the studio it lays. |
| [`quillkit`](packages/quillkit)           | The tool's former name: its `quillkit` command runs `quillmark`.                                                  |
| [`quillmark-cli`](packages/quillmark-cli) | Another name for the tool: its `quillmark-cli` command runs `quillmark`.                                          |
| [`playground`](packages/playground)       | The app that composes them, for a developer reading the library; deployed as the Pages site.                      |

A quill author types one name, `quillmark`, and pins at most one: the tool carries the loader, the engine and the font suite at exact versions, and its clients are built against the same three, so what the gate renders and what a deploy serves are one release.

A package whose JS a consumer imports peers `@quillmark/wasm` and never depends on it, so the consumer supplies the one copy whose linear memory the handles index into; a bundled terminal, imported by nobody, contains it instead, and pins it exactly. `check:deps` holds both halves and the rest of the graph (`scripts/check-deps.mjs`).

What a consumer can change without forking, and what is closed: [svelte/README §Customizing](packages/svelte/README.md#customizing).

[`plugins/quillmark`](plugins/quillmark) is a Claude Code plugin that builds a quill from example documents, or wraps an existing Typst template as one. Install it with `/plugin marketplace add birdorbs/quillmark-js`, then `/plugin install quillmark@quillmark`. It carries the method alone: every command and reference it follows ships inside `quillmark`, so they match the release a quiver pins ([quillmark's README](packages/cli/README.md#building-a-quill-with-claude-code)).

## Development

```sh
npm install                # one install, every package
npm run dev                # the playground at :5173
npm run dev:studio         # the studio client at :5173
npm run build              # quiver, svelte, fonts and collab → quillmark and the playground, in that order
npm run site               # the fixture quills' studio as a deploy serves it, into ./site
npm test                   # every package's suite
npm run check              # types, per package
npm run lint               # prettier, over the repo
npm run gate:fast          # lint, types and the checks through check:fonts, without a build
npm run gate               # gate:fast, then build, bundle and the suite
npm run check:docs         # every cross-doc section reference resolves
npm run check:style        # the closed `--_qm-*` / `--pg-*` / `--st-*` scales
npm run check:deps         # the dependency law
npm run check:svelte       # the Svelte 5 forms, over every package that depends on svelte
npm run check:fonts        # the font suite's files against its manifest
npm run check:bundle       # the same scales, in a built consumer
npm run check:pack         # each package's publish layout, linted by publint
npm run check:registry     # each package's version against the registry's copy
```

Everything runs against the reference quill, [`fixtures/quills/showcase/1.0.0`](fixtures/quills/showcase), a dev fixture at the workspace root, never published (beside it sits `usaf_memo`, a held copy of a shipped quill; see [`fixtures/README.md`](fixtures/README.md)): it declares a field for every control the tier draws and three card kinds, so a surface is exercised against a schema rather than against a mock.

## Invariants

The rules each published package keeps, with the reason for each and the designs already rejected: [`svelte`'s](packages/svelte/prose/INVARIANTS.md), [`quiver`'s](packages/quiver/prose/INVARIANTS.md), [`fonts`'](packages/fonts/prose/INVARIANTS.md), [`collab`'s](packages/collab/prose/INVARIANTS.md), [`quillmark`'s](packages/cli/prose/INVARIANTS.md) (the tool and its studio client), [`quillkit`'s](packages/quillkit/prose/INVARIANTS.md) (its former name, a shim), [`quillmark-cli`'s](packages/quillmark-cli/prose/INVARIANTS.md) (another name, a shim). Work that is not settled lives in GitHub issues.

## License

Apache-2.0: [LICENSE](LICENSE) and [NOTICE](NOTICE). The font files `@quillmark/fonts` bundles keep their upstream licences: [its README](packages/fonts/README.md#licences-and-provenance).

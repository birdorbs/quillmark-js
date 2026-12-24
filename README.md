# quillmark-js

**Turn data into documents.** The JavaScript packages of [Quillmark](https://quillmark.dev/), which turns a document template into a live editor for people and a PDF or Word file. The engine, the other languages and the issues live in [birdorbs/quillmark](https://github.com/birdorbs/quillmark).

Try it in the [playground](https://play.quillmark.dev/), or with Node 22 or later:

```sh
npx quillmark@latest init letter
cd letter && npx quillmark serve --watch --open
```

## Packages

| To                                                                               | Use                                                                                                                              |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Make a template, check it, and run it as a web app                               | [`quillmark`](packages/cli)                                                                                                      |
| Put the live editor and its page in a Svelte app                                 | [`@quillmark/svelte`](packages/svelte)                                                                                           |
| Load many templates, or many versions, in your own app                           | [`@quillmark/quiver`](packages/quiver)                                                                                           |
| Offer writers a choice of fonts                                                  | [`@quillmark/fonts`](packages/fonts)                                                                                             |
| Let several people edit one document                                             | [`@quillmark/collab`](packages/collab)                                                                                           |
| Render from JavaScript, or build your own form in React, Vue or plain JavaScript | [`@quillmark/wasm`](https://github.com/birdorbs/quillmark/blob/main/crates/bindings/wasm/README.md), built in birdorbs/quillmark |

If you already have a Typst project or a PDF form, [`npx quillmark adopt`](packages/cli/README.md#adopting-a-typst-project) makes it a template. From example documents, [Claude Code can build one](https://quillmark.dev/quills/claude-code/).

## Contributing and license

[CONTRIBUTING.md](CONTRIBUTING.md) has the commands and the rules. Apache-2.0: [LICENSE](LICENSE) and [NOTICE](NOTICE). The fonts in `@quillmark/fonts` keep [their own licences](packages/fonts/README.md#licences-and-provenance).

Pre-1.0: any release can change the API. [What that means](https://quillmark.dev/getting-started/why/#stability).

# quillmark-js

The JavaScript packages of [Quillmark](https://quillmark.dev/), which turns a document template into a form people fill in and a PDF or Word file. The engine, the other languages and the issues live in [birdorbs/quillmark](https://github.com/birdorbs/quillmark).

Try it in the [playground](https://play.quillmark.dev/), or with Node 22 or later:

```sh
npx quillmark@latest init letter
cd letter && npx quillmark serve --watch --open
```

## Packages

| To                                                     | Use                                                                                             |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Make a template, check it, and run it as a web app     | [`quillmark`](packages/cli)                                                                     |
| Put the form and its live page in a Svelte app         | [`@quillmark/svelte`](packages/svelte)                                                          |
| Load many templates, or many versions, in your own app | [`@quillmark/quiver`](packages/quiver)                                                          |
| Offer writers a choice of fonts                        | [`@quillmark/fonts`](packages/fonts)                                                            |
| Let several people edit one document                   | [`@quillmark/collab`](packages/collab)                                                          |
| Render from JavaScript with no form                    | [`@quillmark/wasm`](https://www.npmjs.com/package/@quillmark/wasm), built in birdorbs/quillmark |

[`playground`](playground) is Quillmark App as play.quillmark.dev serves it, and [`harness`](packages/harness) is the private app a change to these packages is checked in.

## A Typst project as a Word file

Run these in the project's directory. The second writes `out/<name>.docx`.

```sh
npx quillmark adopt main.typ
npx quillmark render -f docx
```

[Typst to Word](https://quillmark.dev/typst-to-word/) says what carries over.

## Claude Code plugin

[`plugins/quillmark`](plugins/quillmark) builds a template from example documents, or from a Typst template. Install it with `/plugin marketplace add birdorbs/quillmark-js`, then `/plugin install quillmark@quillmark` ([more](packages/cli/README.md#building-a-quill-with-claude-code)).

## Contributing and license

[CONTRIBUTING.md](CONTRIBUTING.md) has the commands and the rules. Apache-2.0: [LICENSE](LICENSE) and [NOTICE](NOTICE). The fonts in `@quillmark/fonts` keep [their own licences](packages/fonts/README.md#licences-and-provenance).

Pre-1.0: any release can change the API. [What that means](https://quillmark.dev/getting-started/why/#stability).

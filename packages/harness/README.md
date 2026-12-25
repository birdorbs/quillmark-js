# harness

A private app that is not deployed: [play.quillmark.dev](https://play.quillmark.dev/) serves Quillmark App, from [`playground/`](../../playground/README.md). The harness composes `@quillmark/svelte` and `@quillmark/quiver`, and it is where a change to them is checked by hand. The rules it keeps are svelte/INVARIANTS §"The harness".

## Routes

- **`/`**: the editor and the preview on a workspace, with a quill picker and a download. It opens on `invoice`, from `showcase/`. Pasted images live in memory until the page reloads.
- **`/fill`**: `<Fill>`, which is experimental and in no published app, beside the editor over `sample_form`, a PDF form. `?solo` mounts Fill alone.
- **`/surfaces`**: the preview and the editor with no workspace, each over its own document.
- **`/embed`**: the editor and the preview standing in a page, on the preset's `.qm-embed`. `?width=40rem` narrows the column, `?tabs` adds the tabs and the picker of quillmark.dev's front page, and `?quill=<name>` opens another quill.

Nothing links to `/fill`, `/surfaces` and `/embed`: go to their addresses.

Flags on `/`:

| Flag             | What it does                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| `?quill=<name>`  | Open another quill, `letter`, `showcase`, `fill_lab` or `ieee_paper` among them. `/fill` takes it too |
| `?examples=off`  | Open the blank form rather than the example                                                           |
| `?review`        | Show proposed changes, with `?quill=showcase`                                                         |
| `?collab=<room>` | Join the document to every tab on the same room                                                       |
| `?stats`         | Show what the link between editor and page last did                                                   |
| `?worker`        | Compile and paint in a Web Worker (`WorkerEngine`)                                                    |
| `?diagnostics`   | Add a button that injects a render error                                                              |
| `?tips`          | Show guidance on the fields                                                                           |
| `?foreign`       | Add a card of a kind the quill does not declare                                                       |

`showcase/ieee_paper` is a copy of quillmark's `crates/fixtures/resources/quills/ieee_paper`: re-copy it whole to move it. Its example holds captioned tables, equations, citations and cross-references.

## Reaching it from source

`npm run dev` builds the sibling packages, clears the Vite and SvelteKit caches and serves the harness. Use it rather than `vite dev`, since the app reads the siblings from their `dist` and a partial rebuild serves old CSS without a word.

`npm run probe -- '<expr>'` does the same, evaluates an expression in a real browser against the page and prints the result as JSON. Use it to ask about layout, painting or scrolling, which jsdom does not compute. TESTING.md §Assertions says which answers may become a committed test.

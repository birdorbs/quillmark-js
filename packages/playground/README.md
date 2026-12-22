# playground

The private app that composes `@quillmark/svelte` and `@quillmark/quiver`: the reference consumer of the workspace, the manual harness for what a unit test cannot reach, and the project's Pages site. The rules it keeps are svelte/INVARIANTS §"The playground".

## Routes

- **`/`**: the split-pane shell and the harness, on a workspace for each document it opens, with the quill picker and a download of the document in hand. Picking a quill writes it to the URL as `?quill=`, and a pick, the Examples toggle or a reload over a document the reader has edited asks before it drops the edits. `/playground`, its earlier address, redirects here with its flags.
- **`/` images**: the front page passes the editor and the workspace an in-memory attachment store, so a pasted PNG or JPEG, or one an `image` field takes, draws in the editor and the preview until the page reloads.
- **`/fill`**: `<Fill>` beside the visual editor on one workspace, over `sample_form`, a copy of quillmark's acroform fixture kept in `showcase/`: the workspace takes Fill as its preview, and each surface re-reads what the other wrote. `?solo` mounts Fill alone, compiling its own session, the buttons under it being its `undo()` and `redo()`, and `?quill=` opens another quill, `fill_lab` among them: a form beside it in `showcase/` with radio buttons, number boxes, a default, a small box and a date. Reached by its address; no chrome links it.
- **`/surfaces`**: the preview and the visual editor wired on their own verbs with no workspace under them, each over its own document, with the preview's last hit read back. Reached by its address; no chrome links it.

The quickstart lives on quillmark.dev, so the playground has no landing page: its head carries the site's mark and faces, and links back to the docs and to the self-hosted app, what `quillmark serve` runs over a reader's own quills. `/` draws the head the preset draws for a tool, as the app does (svelte THEMING §"The head, if you are building a tool"): the quill picker as the title, the pane switch under the threshold, and Examples and the download as the verbs. It shows the framework and nothing of the app's: no drawer, no document names, no links that carry a document.

`/` opens on `invoice`, a copy of quillmark's invoice fixture kept in `showcase/` and packed beside the workspace's fixtures and the starter `letter` by `scripts/build-quiver.mjs`, so a visitor first meets a document whose totals, due date and stamp answer their first edit; `?quill=<name>` opens another, such as `?quill=letter` or `?quill=showcase`. Re-copy `showcase/invoice` whole from quillmark's `crates/fixtures/resources/quills/invoice` to move it.

Harness flags on `/`: `?stats` stands up the strip's readouts of what the bridge last did, `?diagnostics` the button that injects a stand-in render error, `?examples=off` opens on the seed rather than the example document, `?tips` supplies a guidance channel, `?worker` compiles and paints in a Web Worker (`WorkerEngine`), `?foreign` adds a card whose kind the schema cannot project, `?review` stands a reviewer's answer over the showcase's example (`?quill=showcase&review`), as the list `proposalsBetween` makes of it for the editor to draw, with the preview painting the page as it would read with every open item taken, and `?collab=<room>` opens the document as a live session over `localStorage`, every tab of the origin on the same room editing one document.

## Reaching it from source

What a unit test cannot reach is here: canvas paint, scroll virtualization, DPR, the click round-trip, and every CSS fact jsdom computes no layout for. The app resolves the sibling packages through their `dist`, so what it serves is the last build, and every partial refresh sequence serves stale CSS silently. So the sequence is one verb: `npm run dev` (`scripts/playground.mjs`) rebuilds the siblings, drops the Vite and SvelteKit caches, and restarts a server it owns by pid.

`npm run probe -- '<expr>'` is the same sequence with an expression evaluated in a real browser against the served page, printed as JSON. It is how a layout fact about a mounted surface is asked at all. What an answer may then be committed as is one of the two shapes in TESTING.md §Assertions; what the probe is for is the pass before that, where what is wrong is not yet known.

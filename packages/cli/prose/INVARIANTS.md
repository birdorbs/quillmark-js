# quillmark invariants

The rules a change to `quillmark` must keep, the reason behind each, and the designs already weighed and rejected: the bin, and the client it lays. The verbs, their flags, the deploy layout and what a host owes it are the [README](../README.md). A rule belongs here only if a capable reader of the code would plausibly break it, and a change that breaks one updates this page in the same commit, with the new reason.

## The tool

### What a verb acts on

**A build or a pack lands outside a quill.** Everything in a quill's directory but `out/` at its root is the quill, so a file written elsewhere there rides in its next pack and in every `.quill` after, and a site or a `.quill` there would carry the last one. `out/` is reserved by quillmark's `QuillExclude` and left out by quiver's `readQuillTree`, the one walk of a quill here, so `pack` run inside a lone quill writes its `.quill` to `out/`, and `build` there lays `out/dist/`. An `-o` inside the quill and outside `out/` is refused. A `quills/` folder's root is not a quill, so `dist/` there stays the default. Rejected: writing beside the quill, which put files in a directory the author did not open and, in a `quills/` folder, among the versions. `render`'s default is the shared grammar's (§"-o is a file"), which writes into `out/` too. What else a quill's directory holds that is not the quill is `quill.exclude`'s to say, read by the engine's matcher; `adopt` writes no `exclude`: the first adopt makes everything in the folder the quill, refusing a file over the budget by name and saying to move it out, and after it `Quill.yaml` is the author's to edit. Rejected: seeding defaults such as `*.pdf`, `*.docx` or a `typst.toml`'s `exclude`, which leave out a file the plate reads and need a retry keyed to the engine's error text to take it back; and an `adopt --exclude` flag, which nobody has needed, since after the first adopt `Quill.yaml` is the place. Adopt's suggested `render -f docx` writes into `out/`, so it adds nothing to the quill.

### The shared grammar

**`render` and `check` accept every native invocation with the same result**: the exit code, the JSON report and the files written. The native reference page is the specification, and quillmark pinned to a release implements that release's grammar. quillmark only adds verbs, targets and flags; it never gives a shared spelling a second meaning. Rejected: two grammars, which is how the two tools came to disagree on what `-o` and checking a quill mean.

**A render with no `-o` never lands inside the quill.** Where the default would fall inside the quill directory, the file is written beside that directory, since everything in a quill is packed with it and a render run from inside the quill is the common case. An explicit `-o` is written where it names, and what it puts in the quill is the author's to keep. Rejected: skipping rendered files by a stamp at pack time, which needs every format to carry one and packs nothing the author named less predictably; and refusing to render inside a quill, which breaks the Typst hook.

### Output and exit codes

**stdout carries the result and stderr the diagnostics**, so `render -o -` pipes and a file list reads in a script.

**`--json` prints one object and nothing else**: `ok`, `files`, `diagnostics` (each with `severity`, `code`, `message`, `file`, `line`, `col`, `hint`) and `next`, with a verb's own facts beside them. A refusal under `--json` is a report too. The serving verbs take none, since they print an address and run on, and neither does `docs`, whose output is a page.

**`0` is done, `1` the thing is wrong, and `2` the invocation is wrong**, so a CI step or an agent tells a broken quill from a mistyped command. An old spelling fails with a line naming its replacement rather than running as an alias, since both tools are pre-1.0.

### One pin

**Exact, because the client is bundled.** A range would let an install pair this bin with a wasm or quiver its client was not built with, and the gate would pass a render the deployed page does not perform. `check:deps` holds the pins exact. The collection's own `node_modules` decides nothing.

**There is no importable entry**, so no handle minted here reaches another copy of the wasm. Only `check`, `render`, `adopt` and the two serving verbs instantiate the wasm in Node, and a serving verb's main process loads the core build alone, to read the quills it serves; the packer instantiates nothing.

### Where a quill comes from

**Only `adopt` reaches the network, and only Typst Universe.** A fetched package is vendored into the quill and kept nowhere else, so a render still fetches nothing. A render that misses a `@preview` package, or a family `@quillmark/fonts` lays, names `adopt` in that diagnostic's hint instead, so what renders is what the quill holds and packs. A package under another namespace is the adopter's to lay.

**No installed font is read.** A family no file supplies is reported for the person to supply, so no font leaves a machine by this tool's hand. The faces the Typst CLI embeds come out of `@quillmark/fonts` with their licence texts, since a bare Typst document expects them, New Computer Modern as the TrueType build a Word file can embed, and so do the TeX Gyre families templates name.

### The local loop

**The server answers only the names it is told.** `serve` binds loopback unless told another address, and a page on another site can still reach a loopback port under a hostname of its own and read the answer as that site's. So a request is answered only under `localhost`, `127.0.0.1`, `[::1]` or a name `--allow-host` gives, and any other gets a 403 in plain text naming the flag and the name it asked by. The server sets no `access-control-allow-origin`, so a page of another origin reads nothing from it. Rejected: answering every name, which leaves the roots readable by any page the author visits; recognizing a forwarding service by its environment, which is code per vendor for what the 403 already tells the author; and an HTML refusal, which would say a name the requester chose back into a page.

**`--watch` is `serve` with the author's preset, not another server.** It packs drafts, repacks on every save and streams a word to the page when one lands, stamps the author's controls on, starts one render process on the first request, and leaves a quill that does not load out with a line rather than refusing to start, since a quill mid-edit is broken as often as not. Every other rule of `serve` holds under it: the bind, the names it answers, `app.yaml`. A link opens nowhere under it, since the author's page keeps no document. Rejected: a separate `studio` verb, which was this server under a second name with its own port, help and docs, so authors and deployers learned two commands for one page; and a `--watch` that only repacks, which leaves the loop an author always wants needing `--drafts` and `web.author_controls` beside it.

### The deploy layout

**What can refuse is read before anything is cleared**, so a refused quill leaves the last deploy standing. An `--out` holding the source or the working directory is refused, and so is one inside a quill's directory.

## The app

**`app.yaml` is the deployer's, and it names no secret.** It configures the app over the quills: its name, which quills, what is served, where it listens and the limits on what it is asked. Every key is optional and an unknown one is refused, since a misspelled limit read as absent runs as the default without a word. `--port` beats `PORT`, which a hosting platform sets, and `PORT` beats `listen.port`.

**`app.yaml` and `app.css` never live inside a quill.** Everything in a quill's directory but `out/` rides in its next pack, so either file there would ship in every `.quill` after it, and both are refused where a walk up from them finds a `Quill.yaml`. A lone quill serves with no config; one that wants some is named from outside with `--config` or moved under `quills/`.

**A request's document is parsed only in a child process.** The engine has no time or memory budget, and a trap leaves its instance unusable, so the main process answers from the quills it loaded at start and never reads a document; every validate and render runs in a pool of forked processes behind a bounded queue. Processes rather than worker threads, since neither WASM build declares a memory maximum and a runaway render in a thread takes the server's own memory. A child is replaced, its successor started first, after a trap, a timeout, a number of jobs or memory past a threshold, since WASM memory only grows. Under `--watch` the pool is one child, started on the first request and replaced after each repack.

**There is no authentication.** `serve` binds loopback by default; given another address it prints that there is none, and the proxy or the private network in front of it decides who reaches it. A public address answers only the names `allow_hosts` lists, so it refuses to start with none. `/healthz` alone is answered whatever name it is asked by, since a platform probes the container by its address and the answer names nothing but how many render processes are ready.

**The app keeps what the reader edits, and nothing they only looked at.** A document joins the browser's drawer (IndexedDB, one database per base) at its first edit, whatever it opened from: the example, a link, the drawer's Duplicate; a file the reader opens joins at once (§"A file carries the document"). It is kept as `toStored()` JSON, never markdown, since the stored format carries a version that later releases read forward and markdown's syntax moves without one; a document whose version is no longer served opens on the newest through `quill.conform`, which names what it will not take. A reload returns the tab's document (`sessionStorage`), and a new visit opens the last-edited document, since a returning reader came back to their work; the example is a first visit's, and New is where a fresh form starts, so the head names the document before anything is typed over it. An address naming another quill opens that quill afresh. The page asks for persistent storage at the first keep. Deleting the document on screen opens the next one, or the form's example where none is left, and Undo opens it again, since the form left on screen after a delete would read as the reader's work reset. Rejected: a Save button, which makes the reader the one who remembers; and keeping on open, which fills the drawer with examples nobody touched.

**One tab edits a kept document at a time.** The tab holding its Web Lock autosaves; another tab showing it is inert until **Edit here** steals the lock and reopens from what was last saved, and the tab that lost it stops writing. Two tabs autosaving one record is a save race whichever wins.

**A link carries the document, in the fragment.** `#doc=1.<base64url>` is the stored JSON, deflate-raw compressed, behind a format version, so opening one sends the server no document. `POST /api/link` writes the same fragment from the request's document, so a caller makes a prefilled link with no binding; its encoder in `operations.ts` and the page's decoder in `client/doclink.ts` are two copies of one format, and `serve.api.test.ts` opens the API's link with the page's decoder. The sender's name for it rides beside as `&name=`, which the head shows and the first edit keeps, since a link that arrived unnamed reads as the form's own example. A kept copy records a digest of the document the link carried, its name aside, so the same link opens the reader's copy, with the document as sent one press away. A link that does not decode opens the example and says so.

**A file carries the document.** Browser storage is not a keep, since Safari evicts a site's after about a week without a visit and a downloaded PDF does not reopen, so **Save as file** writes the stored JSON a link carries and the drawer keeps, named `<name>.quillmark.json`: `.json` last, so every system and editor reads it as JSON, and `.quillmark` before it, so the reader tells it from other JSON and from a `.quill`, which is a packed quill. **Open file** in the drawer, and a file dropped on the page, read it back through `Document.fromStored` as a kept document opens, a version no longer served landing on the newest through `quill.conform`; any `.json` is offered, since a renamed file still holds the document, and the file's name less its extension names it. An opened file is kept at once, unlike a link: the reader chose it, and it is how their work returns to a drawer the browser cleared; one whose document the drawer holds as it stands opens that one rather than a copy. A file that does not parse, or names a quill not served, is refused by a line in the head naming the form, and the document on screen stays. Under `--watch` the page keeps nothing and its door is the source, so it offers neither. Rejected: markdown as the file, whose syntax moves between releases with nothing to migrate it; and a bare `.json`, which neither the reader nor their system tells from any other.

**A browser page elsewhere does not spend the API.** A request with an `Origin` other than the app's own is refused unless `api.cors_origins` lists it, since any page a visitor opens could otherwise post renders through their browser to a server on their network; a request with no `Origin` is not a browser's and passes, since it can reach the server anyway.

**There is no rate limit.** The workers and the bounded queue cap what the server spends at once, and a full queue answers `503` with `Retry-After`; how often one caller may ask is decided in front of the server, where who the caller is is known, as authentication is. Rejected: a per-address rate, which behind a proxy counts the proxy's address and turns everyone away together, and which a public render endpoint needs only once it has callers to tell apart.

## Authoring

### The door rule

**`@quillmark/quiver` owns the authored source layout and every door onto it; a door moves bytes into the layout and does not know what the bytes mean.** A door that must parse a `Quill.yaml` is the author's page's, and quillmark's job is to hang it. No write door exists yet: designing a protocol before there is an editor to shape it is how the wrong one gets built.

# quillmark invariants

The rules a change to `quillmark` must keep, the reason behind each, and the designs already weighed and rejected: the bin, and the client it lays, studio. The verbs, their flags, the deploy layout and what a host owes it are the [README](../README.md). A rule belongs here only if a capable reader of the code would plausibly break it, and a change that breaks one updates this page in the same commit, with the new reason.

## The tool

**quillmark is the only name in the toolchain an author installs, and nothing needs it installed.** `npx quillmark` runs every verb in any directory; a project that pins the tool lists `quillmark` in `devDependencies` and nothing else. The loaders a browser consumer reaches stay `@quillmark/quiver`'s. Not a generator and not a library. It renders for an author, and it serves an app over quills the person running it chose; a theme is the documented dials, never selectors (§"The app").

**An author learns a quill, a `.quill` and a folder of versions, and no fourth thing.** A quill is a directory holding `Quill.yaml`, a `.quill` is that directory packed into one file, and several quills or several versions of one sit at `quills/<name>/<x.y.z>/`. The bin's words, help and reports name those three; "quiver" is `@quillmark/quiver`'s, the library a web app loads quills through, and the built index's file name. The app is a fourth thing, and it belongs to whoever runs it rather than to the author: `init`, `adopt`, `render` and `pack` never read `app.yaml` or `app.css`, and only `studio`, `serve` and `build` act on them; `check` holds the two in the working directory to what `serve` and `build` would refuse, without packing or listening, so one gate in CI covers a deploy.

### Verbs and targets

**quillmark is the Quillmark CLI, and the native `qmcli` binary is its two-verb subset.** The native binary keeps `render` and `check` for a Rust developer or a CI job with no Node; everything else is quillmark's alone.

### What a verb acts on

**One rule resolves every verb's argument**: a directory holding `Quill.yaml` or a `.quill` file is that quill, a directory holding `quills/` every quill in it, a markdown file that document with the quill its `$quill:` line names, and a bare snake_case word, with an optional `@version`, that quill in the enclosing `quills/`. Every verb takes these, `studio`, `build` and `pack` all but the document. Any other file is refused as an invocation, a `.typ` file with the `adopt` that makes its project a quill, since a Typst user's habit is `render main.typ`. With nothing named, the verb walks up from the working directory to the nearest `Quill.yaml`, or `quills/` holding a quill, as cargo finds a package or a workspace. An argument with a `/` or an extension is a path, and so is a bare word naming a quill or a directory holding `quills/` in the working directory, since the native CLI reads every argument as a path and `render letter` must mean one thing in both tools.

**The walk up takes a `quills/` only where it holds a `<name>/<x.y.z>/Quill.yaml`.** `quills/` is a common folder name, and a walk that stopped at any of them would answer a verb run inside an unrelated project with a collection of nothing. A directory named outright is taken with an empty `quills/`, since the author pointed at it. Rejected: `Quiver.yaml` as the marker, a file every collection had to carry for the walk's sake (quiver/INVARIANTS §"The source layout"). A `Quiver.yaml` still standing beside `quills/` is a warning from `check` and nothing else, so a collection upgrades by deleting a file.

**A quill stands alone.** A `quills/` folder holds quills, as a cargo workspace holds packages, and nothing requires one: a directory holding `Quill.yaml` renders, checks, opens in studio, builds and packs where it is, with no install and no version directory. That is what lets a Typst user adopt a project in place and render it in the next command. Rejected: the collection as the working directory, with no verb taking a path to it, which made an adopted project unrenderable until it was moved under `quills/`.

**A document finds its quill** by its `$quill:` line: the quill it sits in or beside, else that quill in the nearest `quills/` above it, else above the working directory. Given beside a quill, it is held to that quill, and a `$quill:` naming another is refused.

**No verb takes a target word.** `studio` opens the studio client on what it is given, `build` lays that client with the packed quills as a site, and `pack` writes the packed quills alone, a `.quill` for one quill and a built quiver for a `quills/` folder. Rejected: target words, and `studio build` style subcommands, since a bare word after a verb is a quill's name; `build quiver`, `build studio` and `studio quiver` fail naming their replacement where the word names no quill. Rejected: an `app` target word, a form site configured per collection, since past its name and look every change was a custom shell written from scratch that left the target behind; an installed editor that opens any document is a different product. An app is configured by `app.yaml` beside the quills instead, and that boundary still holds: the file covers the name, the look and a few switches, and a form site past those is a custom shell on `createWorkspace`.

**`pack` on a `quills/` folder needs `-o`.** Its output is a directory `pack` owns outright and clears, and any default would sit where `build`'s `dist/` does or be a name nobody chose. One quill's `.quill` has an unambiguous default, `<name>-<version>.quill`.

**A build or a pack lands outside a quill.** Everything in a quill's directory but `out/` at its root is the quill, so a file written elsewhere there rides in its next pack and in every `.quill` after, and a site or a `.quill` there would carry the last one. `out/` is reserved by quillmark's `QuillExclude` and left out by quiver's `readQuillTree`, the one walk of a quill here, so `pack` run inside a lone quill writes its `.quill` to `out/`, and `build` there lays `out/dist/`. An `-o` inside the quill and outside `out/` is refused. A `quills/` folder's root is not a quill, so `dist/` there stays the default. Rejected: writing beside the quill, which put files in a directory the author did not open and, in a `quills/` folder, among the versions. `render`'s default is the shared grammar's (§"-o is a file"), which writes into `out/` too. What else a quill's directory holds that is not the quill is `quill.exclude`'s to say, read by the engine's matcher; `adopt` writes no `exclude`: the first adopt makes everything in the folder the quill, refusing a file over the budget by name and saying to move it out, and after it `Quill.yaml` is the author's to edit. Rejected: seeding defaults such as `*.pdf`, `*.docx` or a `typst.toml`'s `exclude`, which leave out a file the plate reads and need a retry keyed to the engine's error text to take it back; and an `adopt --exclude` flag, which nobody has needed, since after the first adopt `Quill.yaml` is the place. Adopt's suggested `render -f docx` writes into `out/`, so it adds nothing to the quill.

### The shared grammar

**`render` and `check` accept every native invocation with the same result**: the exit code, the JSON report and the files written. The native reference page is the specification, and quillmark pinned to a release implements that release's grammar. quillmark only adds verbs, targets and flags; it never gives a shared spelling a second meaning. Rejected: two grammars, which is how the two tools came to disagree on what `-o` and checking a quill mean.

**`-o` is a file and its extension picks the format.** `-f` is for when there is no `-o`, and disagreeing with one is refused. An `-o` naming no format, `-o out.odt` or `-o out`, needs `-f`, since writing a PDF under any name reads as success at what was not asked. Without `-o` the file lands beside the document, or in the working directory named after the quill, and pages of PNG or SVG are numbered.

**A render with no `-o` never lands inside the quill.** Where the default would fall inside the quill directory, the file is written beside that directory, since everything in a quill is packed with it and a render run from inside the quill is the common case. An explicit `-o` is written where it names, and what it puts in the quill is the author's to keep. Rejected: skipping rendered files by a stamp at pack time, which needs every format to carry one and packs nothing the author named less predictably; and refusing to render inside a quill, which breaks the Typst hook.

**With no document, `render` renders the example**, the page with every field filled, or the blank form where the quill declares no example; `--blank` asks for the blank form. The example is what a person adopting or judging a quill wants to see first.

**The one stated difference is fonts.** `render` and `check` build their engine over the `@quillmark/fonts` suite, as every client does, and the native binary renders with the quill's own fonts and `--font` alone (fonts/INVARIANTS §"The font library belongs to the client that builds the engine, never to the content it opens"). A quill that names a suite family without carrying it renders here and warns there.

### Output and exit codes

**stdout carries the result and stderr the diagnostics**, so `render -o -` pipes and a file list reads in a script.

**Text prints a repeated warning once; `--json` reports every diagnostic.** In the text of `render` and `check`, warnings sharing a code and message are one entry, the first, with how many there were, since one cause raised at every equation of a paper would otherwise bury the line that differs. Errors print one each. A report keeps each warning with its location, for a consumer that walks them.

**`--json` prints one object and nothing else**: `ok`, `files`, `diagnostics` (each with `severity`, `code`, `message`, `file`, `line`, `col`, `hint`) and `next`, with a verb's own facts beside them. A refusal under `--json` is a report too. The serving verbs take none, since they print an address and run on, and neither does `docs`, whose output is a page.

**`0` is done, `1` the thing is wrong, and `2` the invocation is wrong**, so a CI step or an agent tells a broken quill from a mistyped command. An old spelling fails with a line naming its replacement rather than running as an alias, since both tools are pre-1.0.

**A refused command line prints its cause and where the options are, never the help.** Under a mistyped flag the grammar would push the one line that says what is wrong off a short terminal; a line that already names the command to run gets no pointer. Help is printed when asked for, grouped by what a verb is for, and each verb's grammar is under its own `--help` alone. An unknown verb is refused with `--help` as without it, since the top-level help printed for it would read as success at what was not asked. The top-level help names quills of every backend and ends with the Typst hook as its example.

**Text names a path from where the author stands; `--json` names it as the engine does.** A diagnostic inside a quill run from its parent points at `src/main.typ`, the file the author opens, while a report's `file` stays relative to the quill, so no consumer of the report changes when a verb is run from elsewhere. A quill that declares no field is named by its plate file, since its empty document and blank form are that file and nothing else: `src/main.typ does not compile`.

**`studio` and `serve` are one server with two presets.** `serve` packs once and serves the app; `studio` is the same server with drafts, a repack on save and the author's controls. Two servers would drift as two gates did. `preview` is a retired spelling naming `serve`, which answers under a static host's rules and needs no build.

**No base path is configured.** Each client resolves everything relative to `document.baseURI`, so one build serves a root, a subpath and a preview URL unchanged.

### One pin

**The runtime dependencies are `@quillmark/wasm`, `@quillmark/quiver` and `@quillmark/fonts`, all at exact versions, and `yaml`, which reads `app.yaml`.** A third-party dependency is admitted only pinned exact and with no dependencies of its own, so an install of the tool resolves the same tree everywhere. The bin packs with the quiver it carries, `check` renders with the wasm and fonts it carries, and the client is built against the same three, so what the gate renders, what `studio` shows and what a deploy serves are one release by construction. An author upgrades the whole set by moving one devDependency.

**Exact, because the client is bundled.** A range would let an install pair this bin with a wasm or quiver its client was not built with, and the gate would pass a render the deployed page does not perform. `check:deps` holds the pins exact. The collection's own `node_modules` decides nothing.

**There is no importable entry**, so no handle minted here reaches another copy of the wasm. Only `check`, `render`, `adopt` and the two serving verbs instantiate the wasm in Node, and a serving verb's main process loads the core build alone, to read the quills it serves; the packer instantiates nothing.

**What an agent building a quill needs ships in the package, and is read, never imported.** `skill/` holds the commands, the reference pages and the two scripts that measure a PDF, `docs` prints the pages and names where the scripts are, and the Claude Code plugin reads them through `npx quillmark docs` and names nothing else. A plugin is installed once on a machine while the quillmark that runs is whichever `npx` resolves or a project pins, so a verb or a schema key written into the plugin would be wrong for every project on another release; read off the tool, the pages are the running release's. The scripts' PDF reader is the author's to install: carried, it would add its weight to every install, most of which no agent builds. Rejected: a minimum-version check in the plugin, which catches a plugin newer than the tool and misses the older one.

### The gate

**`check` is what an author is blocked on; `studio` and the deploys are what they look at.** `check` runs in their CI and fails a build, and nothing fails a build on a client's verdict, which is what lets a client's chrome, weight and wasm be its own problem.

**The gate renders a quill's empty, blank and example documents**: the empty one with no card and no field, the blank form a reader starts from, and the example where the quill declares one, so it proves the plate renders whatever a reader can be holding. Checking documents is a different question, answered by holding each to its quill's schema. The verdict on a quill alone is the engine's `Engine.check`, the judgment the native `qmcli check` makes, so the two tools cannot disagree on a quill, and the engine's `conformance.json` runs against the built bin in this suite as it runs against `qmcli` in the engine's. Rejected: a second gate written here, which drifted from the native one.

**What an author wrote is held to every diagnostic.** A quill's example document fails on any diagnostic `quill.validate` raises, warnings included, since every value in it is the author's to fix. The render's own warnings and the quill's load warnings fail it only under `--strict`.

**One door.** An author on another test runner spawns the bin and gates what CI gates. Rejected: a second entry onto the verdict, which would be a second answer under one name.

**No lint on descriptions.** A field or card kind without a `description` passes: a titled group or kind is labelled by its title, and the reference quills the skill teaches from declare none on either. Rejected: the native `validate` warning on every field and kind without one, which failed those quills under `--strict`.

### Starting a quill

**The starter is a quill the suite gates**, so a scaffold that stops rendering fails CI before it fails an author on their first command.

**One shape, no options.** `init` lays a lone quill, `Quill.yaml` and `plate.typ` in the directory, named after the directory by the snake_case rule `adopt` names a project by. The quill is the smallest one worth reading, since the first thing an author does is rename and delete. It ships no font and declares `CC0-1.0`, so nothing in it is a licensing question until the author names their own.

**`init` writes the quill and nothing beside it.** No `package.json`, since `npx quillmark` runs every verb without one; no `.gitignore`, since a lone quill grows no `node_modules/` and no `dist/` inside it (§"A build or a pack lands outside a quill"); no `.prettierignore`, since the starter lays no markdown whose `~~~` fence prettier would rewrite. Rejected: laying a `quills/<name>/<version>/` collection, which made the first thing an author met the fourth concept §"An author learns a quill" keeps out.

**`init` refuses rather than merges.** A starter file already in the directory fails the verb before anything is written.

### Where a quill comes from

**`adopt` makes a directory a quill and knows no `quills/` folder.** A project is adopted where it stands, or as a copy where `--out` names, and where a quill belongs is the caller's to say. Rejected: laying the quill under `quills/` when the working directory holds one, which makes one command do two things by where it is run.

**The Typst hook changes only on purpose.** In a Typst project's directory, outside any `quills/` folder, `npx quillmark adopt main.typ` adopts the project where it stands and prints `npx quillmark render -f docx` as its next step, and `npx quillmark render -f docx` there writes the Word file to `out/<name>.docx`. Launch posts nobody can edit quote both lines. quillmark is pre-1.0 and they can change like any spelling, but a change to where `adopt` lays a local project by default, or to `render` finding the quill in the working directory, breaks them, so it lands as a marked break whose old spelling fails with a line naming the new one.

**The render is `adopt`'s only compiler.** Packages are found by reading the imports, and the quill is proved by rendering its seed through the wasm `check` renders through. Nothing is written unless that render passes, so a refused project is left as it was and can be adopted again.

**`adopt` runs again on its own quill, and only adds.** `Quill.yaml` is written where it is absent and never touched where it is present: the name and plate are read from it as a render reads them, so a main file other than its plate, or a `--name` other than its name, is refused rather than written back. Packages and fonts are topped up by writing files into `packages/<name>-<version>/` and `assets/fonts/`, never by clearing either, since an author lays their own fonts and packages there; a package directory holding its `typst.toml` is taken as laid, vendored or the author's own under any namespace, and not fetched, so a rerun reaches the network only for a new import, and nothing the plate stopped reaching is removed. With no file named, `adopt` takes the nearest `Quill.yaml` at or above the working directory. The one refusal left is `packages/` with no `Quill.yaml`: a project laying its own packages, which adopt would write into with no quill to say it had. Rejected: refusing every directory holding `Quill.yaml`, which made the fix for a new import deleting what adopt had laid; and clearing `packages/` before vendoring, which takes the author's own. Rejected: a native command that compiles the project against the machine, which put Typst's package directories, the installed fonts and `typst-kit` in the Rust a render is built from.

**Only `adopt` reaches the network, and only Typst Universe.** A fetched package is vendored into the quill and kept nowhere else, so a render still fetches nothing. A render that misses a `@preview` package, or a family `@quillmark/fonts` lays, names `adopt` in that diagnostic's hint instead, so what renders is what the quill holds and packs. A package under another namespace is the adopter's to lay.

**No installed font is read.** A family no file supplies is reported for the person to supply, so no font leaves a machine by this tool's hand. The faces the Typst CLI embeds come out of `@quillmark/fonts` with their licence texts, since a bare Typst document expects them, New Computer Modern as the TrueType build a Word file can embed, and so do the TeX Gyre families templates name (fonts/INVARIANTS §"Typst's own faces").

**A Typst family is carried when the pages or the missing families change without it.** The render names no face it used, so each family is left out in turn and the pages compared, and with them the families the render reports it lacks, since a family named only as a fallback leaves the pages as they were and still draws a warning.

**`adopt` warns about a licence and refuses over none.** Following one is the adopter's.

### The local loop

**Studio's pack always includes drafts**, since a quill under `0.1.0` is the likeliest thing on an author's screen.

**The pack landing whole is quiver's** (quiver/INVARIANTS §"The generation lands whole"). What is left here is the trigger: watcher bursts collapse to one repack, a build's `dist/` is filtered out of the watch and the pack lands outside the source, so it does not repack forever, and the queue survives a failed pack, since a quill mid-edit is invalid as often as not. A `.quill` is packed once and not watched: it is a file nobody edits in place.

**Each run of `studio` packs into a work directory of its own, under the system's temp directory**, removed when the run exits. Outside the source, it is never a source change, so the watch has nothing of its own to filter, and two runs on one source never share a stage. Rejected: a `node_modules/` work directory under the source, which a lone quill does not have and which a quill's directory would carry; one directory shared by every run, where each process's pack cleared and renamed the other's stage; and that one directory under a cross-process lock, which a crashed process leaves held.

**The server is written rather than borrowed.** A general-purpose static server gets two things wrong here: `.wasm` must be served as `application/wasm` for streaming instantiation, and a path escaping its root must be refused on the resolved path. It compresses the client's `assets/` itself, brotli or gzip as the request admits, once per file, since a hash-named file never changes under its name and the engine alone is 32 MB uncompressed; nothing outside `assets/` is kept compressed, since a repack changes it.

**The server answers only the names it is told.** `studio` binds loopback, and so does `serve` unless told another address, and a page on another site can still reach a loopback port under a hostname of its own and read the answer as that site's. So a request is answered only under `localhost`, `127.0.0.1`, `[::1]` or a name `--allow-host` gives, and any other gets a 403 in plain text naming the flag and the name it asked by. The server sets no `access-control-allow-origin`, so a page of another origin reads nothing from it. Rejected: answering every name, which leaves the roots readable by any page the author visits; recognizing a forwarding service by its environment, which is code per vendor for what the 403 already tells the author; and an HTML refusal, which would say a name the requester chose back into a page.

### The deploy layout

**The verb is the whole encapsulation**, so there is no workflow beside it: a consumer's scripts, this repository's CI and a Pages job all reach the layout by running it.

**What can refuse is read before anything is cleared**, so a refused quill leaves the last deploy standing. An `--out` holding the source or the working directory is refused, and so is one inside a quill's directory.

**What the layout cannot assert is the host's, and it is four rules**: `assets/*` immutable, no edge cache on `quiver/quiver.json`, a missing path answered as a 404, and https. They bind `build`'s output alone; `serve` answers under the first three itself.

**The gate is the recipe's, not `build`'s.** `build` compiles nothing, so a quill whose plate does not compile builds cleanly; every documented recipe runs `check` first.

## The app

**`app.yaml` is the deployer's, and it names no secret.** It configures the app over the quills: its name, which quills, what is served, where it listens and the limits on what it is asked. Every key is optional and an unknown one is refused, since a misspelled limit read as absent runs as the default without a word. `--port` beats `PORT`, which a hosting platform sets, and `PORT` beats `listen.port`.

**`app.yaml` and `app.css` never live inside a quill.** Everything in a quill's directory but `out/` rides in its next pack, so either file there would ship in every `.quill` after it, and both are refused where a walk up from them finds a `Quill.yaml`. A lone quill serves with no config; one that wants some is named from outside with `--config` or moved under `quills/`.

**A theme is the dials and nothing else.** `app.css` sets the `--qm-*` dials `@quillmark/svelte` documents as settable and `color-scheme`, on `:root` and optionally inside `@media`, and the page links it last so it orders after the bundle. A selector reaches markup that is the client's to change in any release, and a `url()`, an `@import` or an `@font-face` fetches what nobody reviewed, so each is refused by its line rather than shipped. Studio's own panel width is not a dial.

**The author's controls are studio's.** Edit source, the Examples switch, the wasm stamp and where in the quill's own files a failure is are for the person writing the quill, and a visitor to the app is not that person, so `serve` and `build` stamp the page with them hidden and `studio` with them shown. `web.author_controls` shows them in a deployment. The page reads the switch off the stamp, so one client is both. Without them there is no picker: a form is chosen where a document starts, in the drawer's New, and named everywhere by its `main.title`, else its name in words, since a visitor picks a form by what it is and a description is a sentence, said beside the label in New and never as the name. Titles and descriptions are stamped when the page is laid, because the built quiver's index holds names alone and reading them in the browser would load every quill. The name is still what `?quill=` links and the API carry.

**One table says what the API does.** `list_quills`, `get_quill`, `validate_document` and `render_document` are each a name, a description and the JSON Schemas of what they take and return, in `src/serve/contract.ts`; the routes, the request check and the OpenAPI document are read off it, and the suite holds every answer to its schema. A second face, such as tools for an agent, is generated from the same table, so two faces cannot say different things. The engine's diagnostic passes through whole, its `path` included.

**A request's document is parsed only in a child process.** The engine has no time or memory budget, and a trap leaves its instance unusable, so the main process answers from the quills it loaded at start and never reads a document; every validate and render runs in a pool of forked processes behind a bounded queue. Processes rather than worker threads, since neither WASM build declares a memory maximum and a runaway render in a thread takes the server's own memory. A child is replaced, its successor started first, after a trap, a timeout, a number of jobs or memory past a threshold, since WASM memory only grows. Studio's pool is one child, started on the first request and replaced after each repack.

**Every quill loads before `serve` listens, and one that does not stops it.** A quill missing from a running app reads as a quill that was never offered; a start that fails names the quill and its diagnostics. `serve` does not run the gate, so the recipe is `check` then `serve`, as it is `check` then `build`.

**There is no authentication.** `serve` binds loopback by default; given another address it prints that there is none, and the proxy or the private network in front of it decides who reaches it. A public address answers only the names `allow_hosts` lists, so it refuses to start with none. `/healthz` alone is answered whatever name it is asked by, since a platform probes the container by its address and the answer names nothing but how many render processes are ready.

**The app keeps what the reader edits, and nothing they only looked at.** A document joins the browser's drawer (IndexedDB, one database per base) at its first edit, whatever it opened from: the example, a link, the drawer's Duplicate. It is kept as `toStored()` JSON, never markdown, since the stored format carries a version that later releases read forward and markdown's syntax moves without one; a document whose version is no longer served opens on the newest through `quill.conform`, which names what it will not take. A reload returns the tab's document (`sessionStorage`), and a new visit opens the last-edited document, since a returning reader came back to their work; the example is a first visit's, and New is where a fresh form starts, so the head names the document before anything is typed over it. An address naming another quill opens that quill afresh. The page asks for persistent storage at the first keep. Deleting the document on screen opens the next one, or the form's example where none is left, and Undo opens it again, since the form left on screen after a delete would read as the reader's work reset. Rejected: a Save button, which makes the reader the one who remembers; and keeping on open, which fills the drawer with examples nobody touched.

**One tab edits a kept document at a time.** The tab holding its Web Lock autosaves; another tab showing it is inert until **Edit here** steals the lock and reopens from what was last saved, and the tab that lost it stops writing. Two tabs autosaving one record is a save race whichever wins.

**A link carries the document, in the fragment.** `#doc=1.<base64url>` is the stored JSON, deflate-raw compressed, behind a format version, so the server never sees a document and any language builds a prefilled link with a binding and a compressor. The sender's name for it rides beside as `&name=`, which the head shows and the first edit keeps, since a link that arrived unnamed reads as the form's own example; the digest below is the document's alone. A kept copy records a digest of the link it opened from, so the same link opens the reader's copy, with the document as sent one press away. A link that does not decode opens the example and says so.

**The head names the document, and its form only as a crumb.** A kept document's name is the title, with its form before it in the meta ink; before the first edit the form's example is what is on screen, and the form is the title. The name is the only sign a document is kept; there is no save status, no first-save notice and no dialog before Copy link. PDF is the one filled button, the other formats under its caret, and Copy link stands beside it; ⌘P is the PDF, since printing the page prints its chrome. A file is named by the document's name, else by its ref as the API names it, and the tab's title carries the name before the site's, since both are where a reader finds the document again. A line in the head appears only when it carries an action. Rejected: the form's picker in the head, which read as converting the document on screen when it started another; Share holding Word, which is an export; and Save file, a file nothing in the app opens.

**A browser page elsewhere does not spend the API.** A request with an `Origin` other than the app's own is refused unless `api.cors_origins` lists it, since any page a visitor opens could otherwise post renders through their browser to a server on their network; a request with no `Origin` is not a browser's and passes, since it can reach the server anyway. One address is held to `limits.requests_per_minute`, which defaults to none on loopback and to 120 elsewhere, so a public bind is never unlimited by omission.

## Studio

The surface a quill author looks at their quills through. `check` answers *does it work*; studio answers *what is it like to use*. Two readers, one client: the author mid-edit against files on disk, and a reader who arrives at a deployed URL over one built quiver.

### Not the playground

**Studio holds the wiring fixed and makes the quill the subject.** The playground holds the quill fixed and makes the wiring the subject, so it shows its instruments; studio hides them and runs the two mounts to the viewport's edges, because every pixel of chrome is one not spent on the quill.

### Opened, not stood on

**The reader who followed a link is owed one line and one door**, in the bands that already exist: the head carries the site's name and description, `name` and `description` from `app.yaml`, and no name where the file gives none, since a directory's name shown as a brand is a guess; it stands in as the tab's title alone. They are stamped into `index.html` by the verb that serves or lays the page, as its title, a description tag and data attributes and never a script, so the page carries its name before any script runs, and since what a site is called is quillmark's concern and not the quiver format's. Rejected: `studio.json` beside `quiver/`, a second file a static host had to serve and the page had to fetch before it could say its name; and `package.json` as the source of the name, a file that names a package rather than an app. Rejected: a landing page, which costs the author a click every boot, and a band above the split, which spends the surfaces' height on prose read once.

**The head is one row at every width.** Wide, it reads the site, the document and the verbs; under the preset's threshold the document is the title, a named one without its crumb, the pane switch and a ⋮ menu end the row, and the site's name and every verb are in the menu. The verbs are one list, a row where there is room and a popover where there is not, so a control has one place in the markup. The pane switch is one control whose thumb marks the open pane, so neither icon is a dead target. Rejected: the stacked head and a switch band under it, which spent a phone's first 350 pixels on chrome before the form; Editor and Preview as words, which take the title's room.

**Studio does not define its own vocabulary.** A paragraph explaining what a quill is would be prose nobody with authority over the document model reviewed, wrong in every deployed studio the moment the model moves. What studio says is limited to what studio is.

**The address bar names the quill** in the grammar `getQuill` takes. A query rather than a path, so no static host needs a rewrite rule, and `replaceState` rather than a push, since back means leave.

**Studio opens nothing on boot and stores nothing**, so an author who never presses a control is where they were, and its reload is the reseed an author asks for. The app is the other case (§"The app keeps what the reader edits").

### A client, and what serves it

**Studio is an ordinary quiver consumer over a built artifact.** A browser cannot read the source layout, so packing, watching and serving are `quillmark studio`'s, and a lone quill or a `.quill` reaches studio as a built quiver of one (quiver/INVARIANTS §"buildQuill is a named door"), which the picker prints rather than offers. The quill is borrowed from the quiver's cache, so studio frees the document, its workspace the session, and nothing else.

**Nothing in the client is importable**, so studio's wasm never lands in an importer's process, which is the thing the artifact's single-copy rule exists to prevent.

**A pack is never the client's.** A quiver is laid beside the client at deploy time, so a built client serves from wherever it is put.

**The bundle names what it carries.** A browser resolves nothing, so the build stamps the versions of the wasm and each bundled sibling (`scripts/carried.mjs`), and the head states the wasm version that painted the page.

**The bridge is the workspace's; the shell's shape is not.** The session's open, the debounced recompile, the merged diagnostics and the caret bridge are `@quillmark/svelte`'s `createWorkspace`, the policy a third-party shell takes too; the bands and the split are the preset's classes on studio's elements, the same import a third-party consumer makes.

### The document is the blueprint's

**Studio holds one document, and it starts as the quill's own**: the example document while **Examples** is on, else the seed. The app, which hides the switch with the rest of the author's controls, starts on the example too, since a first visitor shown a blank form cannot see what the form is for or what it prints. Rejected: a blank start with each `example:` ghosted in its empty field, which reads as an inline suggestion Tab does not take; a way back to the blank form, and an `app.yaml` key choosing the start, which no deployment has asked for. No document of studio's outlives the tab, so reload is the reseed and a `default:` or `example:` edited mid-session appears after F5.

**The example is on by default** because the failures a long list or a wrapping value reveal are invisible on the seed. The toggle is the one key in browser storage, since how an author judges quills is a habit across quills and launches; it holds no document, so nothing stale lands on a field.

### The document has doors

**The rendered file is taken from the snapshot the preview is painting**, so the file never disagrees with the page it was taken from.

**No door here is the write door.** Each moves a document or a render of one; nothing reaches a `Quill.yaml`, a plate or a `quills/` folder (§"The door rule").

### The document survives the quill

**A repack drops the quiver rather than invalidating it**: a new `Quiver`, a re-`getQuill`, the old handles going with the old open. What crosses is the document as canonical markdown, landed through `quill.parse`, so an incompatible schema change strands what it will not take with `conform::*` diagnostics on the controls they name, and nothing is swallowed. A deployed studio listens for nothing.

**A pick, unlike a repack, carries nothing**: a different quill is a different document. Two overlapping opens drop the loser.

### The errors

**A diagnostic is shown where it is about, and nowhere else.** There is no list. A `path` is the document's, and the editor routes it to its control; a `location` is the quill source's, and the strip over the paint names it. A diagnostic with neither reaches nothing, and `check` is where a quill's own faults are answered for.

**A document that will not compile is a state of the paint.** The last good paint stays on screen with the failure laid over it, so breaking and fixing a plate does not resize what is being judged.

**The editor stands either way.** It needs no session, so a failed open costs the preview alone, and the edit that answers the failure retries the open.

### The door rule

**`@quillmark/quiver` owns the authored source layout and every door onto it; a door moves bytes into the layout and does not know what the bytes mean.** A door that must parse a `Quill.yaml` is studio's, and quillmark's job is to hang it. No write door exists yet: designing a protocol before there is an editor to shape it is how the wrong one gets built.

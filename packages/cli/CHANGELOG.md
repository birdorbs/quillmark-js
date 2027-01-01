# Changelog

`quillmark`, formerly `quillkit`. An entry is written into `## Unreleased` by the change that earns it; a release promotes that body to its own version section.

## Unreleased

### Breaking

- **On Quillmark 0.157, a document has one bibliography**, which a `Quill.yaml` declares as `bibliography:` under `document:` and a document holds as `$bibliography`. A quill with a field of `type: bibliography` is refused with the edit to make. [Move your quills and the documents that filled the field](https://quillmark.dev/migrations/0.156-to-0.157/) before you upgrade. Documents this version saves do not open in earlier ones.

### Fixed

- **The app's menus stand out in dark mode**, on a raised tone with a dark shadow, where they matched the bar behind them and glowed white.
- **`check` and `render` answer an unknown font with the families the quill has.** Typst files "IBM Plex Sans Condensed" as a width of "IBM Plex Sans", and the hint said to add the file that was already there.

- **A warning repeated across fields names each of them**, up to ten, where it named the first and said how many times it came.
- **Download and Print carry the number you just typed.** Pressed right after typing, they could send the one before it.
- **A table keeps to the form's column between phone and desktop widths**, where it stuck out on both sides, and on a phone, where it ran to the screen's edges and left its rows' dots no margin.

### New

- **Undo and redo cover the whole document in Quillmark App.** ⌘Z and Ctrl+Z take back the last edit wherever it was, typing, choices, rows and cards alike, and show what changed. A touch screen has arrows for them in the top bar; on a phone, undo stands alone and holding it drops redo beneath it.
- **References open over the preview in Quillmark App**, and over the editor on a phone, so a source is added and cited with the text in reach.
- **`quillmark schema` takes `--json`**, which prints the usual report, with the schema under `schema`.
- **`web.links` takes a relative address**, such as `../`, so an app laid in a folder of a site links back to it wherever the site is deployed.
- **An app with `web.save` off asks before it loses work.** The browser asks before a reload or a close takes an edit that was not downloaded.
- **`web.examples` in `app.yaml` picks the document a template opens on**, as quill names mapped to Markdown files, where a template's own example holds one card of each kind. `build` and `serve` refuse a document that does not fit its template.

### Changed

- **Quillmark App's menus, messages and buttons look like the editor's.** The Download menu, a document's menu and the phone's **⋯** menu have the editor's rows and shadow, the message after a delete is the same light pill, and Download and Preview have the corners a field has.
- **A downloaded file is named for its template**, `Invoice.pdf`, where it carried the quill's name and version. A document you named keeps its name.
- **The count of fields to fix is underlined, and each press goes to the next one.** After a refused Download or Print it says so: "Fix 1 field to download".
- **A file, a picture or a link the app refuses is said in red**, where it read as a hint, and what a visitor reads calls a quill a template.
- **An app that does not load says so and offers Try again**: "The page didn't load. Check your connection.", with the connection named only where it is the cause. Where the form is up and only the preview failed, what was typed stays. The engine's own words show to authors alone, and a visitor's go to the browser's console.
- **On a phone, the button that changes panes names where it goes**, "Preview" from the form and "Edit" from the page, where it was a switch between a pencil and an eye.
- **The starter letter says what it adds.** Its empty body reads "Just your message, since the greeting and signature are added for you.", and the date's help says what the page prints.

## v0.213.0 - 2026-12-27

### Breaking

- **On Quillmark 0.156, a `Quill.yaml` declares `document:` where it said `main:`**, and an address starts at `document`, as `document.subject`. A quill that says `main:` is refused with the edit to make. [Move your quills](https://quillmark.dev/migrations/0.155-to-0.156/) before you upgrade; saved documents open as they are. A document's title is written `# document :: Title` in Markdown, which earlier versions do not read; `# Title` still reads. A card kind of your own named `document` needs another name: call it `document_`, which is how saved documents that hold one open.

### New

- **A new card's title is filled in and selected**, so typing replaces it and one Backspace leaves it blank.
- **`npx quillmark docs design-quill` designs a document nobody has an example of**: its fields, two or three directions to choose from, then the page. The Claude Code plugin runs it as `/quillmark:design-quill`.

### Changed

- **A blank title shows "Title" in gray, and prints nothing.** It showed the kind and a number, "Finding 2", or a heading the page printed. Documents saved before 0.155 keep the headings they printed.
- **The form opens before the preview is ready.** You can type while the renderer and its fonts download, and a spinner stands where the page will be.
- **The guides a coding agent follows, `README` and `make-quill`, are shorter.**

## v0.212.0 - 2026-12-27

### New

- **A card is started by typing.** `#` or `/` at the start of a paragraph lists the quill's cards, and `# Finding` and Enter starts one. A button for each kind of card stands at the end of the document.
- **Backspace at the start of a card's title joins it to the text before it**, and the arrow keys go on from a title to its text and from card to card.
- **Undo and redo cover a card's adding, move and join**, as they do its deletion.
- **A list's rows can be put in order with a finger.**

### Changed

- **A document's cards read as one text.** A title is smaller and closer to what it titles, and the buttons to move or delete a card show with the pointer or the focus on it, and always on a touch screen.

## v0.211.0 - 2026-12-26

### Breaking

- **On Quillmark 0.155, a Markdown document opens on its title**, `# Quarterly report`, with its fields in a `~~~yaml` block below, and each card on a line of its own, `# finding :: Loose railing`. A `$kind:` in a block no longer parses. [Convert your files](https://quillmark.dev/migrations/0.154-to-0.155/) before you upgrade; documents saved in the app or downloaded from it open as they are.

### New

- **Cards and documents have titles**, typed above their fields and printed where the quill prints them. A quill declares one with `title:`, and `label:` names the kind in menus.

## v0.210.1 - 2026-12-26

### Breaking

- **`POST /api/link` and the MCP tool `link_document` are gone.** Under `api: { mcp: true }`, `validate_document` and `POST /api/validate` answer a short `url` that opens the document in the web page. The server keeps the document in memory for 24 hours, up to 256 MB in all, and writes nothing to disk; a restart ends the links.
- **A `#doc=` link no longer opens**, in the page or as a `document`. Someone who still needs one opens it before you upgrade and presses **Download editable copy**; **Open file** reads that file after.
- **`document` takes the new link**, and an expired one is a `404`, `serve::link_expired`.
- **Quillmark App has no Copy link.** Send the PDF, or the file **Download editable copy** writes, which **Open file** reads.

### New

- **A link brings the document's images.** The logo or photo sent as an attachment is on the page when the person opens the link.
- **A document opened from a short link is saved in the browser at once**, so it is there after the link expires. An expired link says so.

## v0.210.0 - 2026-12-25

### Breaking

- **`POST /api/render` needs a `document`, and `blank` is gone.** A request without one is a `400`, where it rendered the quill's example or, under `blank: true`, its blank form. Send `document: {"fields": {}}` for the blank form, and the `example` that `GET /api/quills/{ref}` returns for the example.
- **`POST /api/validate` takes no `strict`.** Read `diagnostics` for whether there is any warning.
- **A request key in the query beside a JSON or multipart body is a `400`**, where `?strict=true` was ignored and the document rendered without it. The query carries the request only beside a `text/markdown` body.

### New

- **`serve` answers MCP at `/api/mcp`** under `api: { mcp: true }` in `app.yaml`, so an assistant lists the quills, reads one, validates a document and makes a link a person opens to finish and download it. It is off by default and keeps nothing.
- **`document` takes a link to a document in the app** wherever it takes Markdown. A link that lost or changed a character is refused, `serve::link_damaged`.

### Changed

- **`serve --watch` keeps the documents you write**, in the browser, as `serve` does, with the drawer, **Open file** and **Download editable copy**. A reload dropped them. An edited document carries over as the template changes, its version included, and one you have not edited shows the template's current example after each save. **New** opens the example again. An app with `web.author_controls` on keeps documents too, unless `web.save` is off.
- **A reload after New stays on the new form**, where it opened the last document edited.
- **`POST /api/validate` runs every check a PDF render does**, and answers `pages`. A missing image, a letter no font holds and the template's own warnings, such as milestones that do not add up to the fee, came only from a render. It takes `attachments`, as a render does, and takes as long as a render.
- **`strict` refuses a Word file only for what validate finds in the document.** A `docx::` warning, about what Word cannot hold, is listed and refuses nothing.

### Fixed

- **`serve` finishes the renders in hand when it is stopped.** SIGTERM and SIGINT killed them, so a deploy dropped requests. It now answers new work `503`, reports no worker ready at `/healthz`, and exits once the last request is answered or `limits.render_timeout_ms` has passed. A second signal ends it at once.
- **A page of a JSON render always carries its `page`**, where a one-page PNG or SVG answer left it out.
- **`POST /api/link` builds its `url` from `X-Forwarded-Host` and `X-Forwarded-Proto` only where they are a host and `http` or `https`**, and otherwise from the address the request reached.
- **A `strict` refusal no longer suggests dropping `strict` where the document has an error**, which a render refuses either way.
- **The OpenAPI document spells `ok` as a boolean constant**, where some client generators dropped every answer that held it.

## v0.209.1 - 2026-12-25

### Changed

- **A shut section's pill is outlined** in Quillmark App, in the line that runs beside an open one, where it was a grey fill.

## v0.209.0 - 2026-12-25

### Breaking

- **`web.documents` in `app.yaml` is `web.save`.** Rename the key; what it turns off is the same. `quillmark` refuses the old name.

### Changed

- **An app with `web.save: false` opens on the editor on a phone**, as every other app does, where it opened on the finished page.

## v0.208.0 - 2026-12-24

### New

- **`init --from` starts a quill from the gallery.** `npx quillmark init my-invoice --from invoice` copies the invoice from [Quillmark Gallery](https://gallery.quillmark.dev/) under the new name, with its fonts, packages and licence, ready to change. An unknown name lists the quills there are.
- **`init` names the guide a coding agent follows**, `npx quillmark docs make-quill`, and that guide now says when to start from the gallery. A copy from the gallery opens its `Quill.yaml` with the same pointer, for an agent that works in it later.
- **Quillmark App has Print.** The button and ⌘P or Ctrl+P open the print dialog on the document's PDF in Chrome and Edge, the share sheet on a phone, and the PDF in a tab in other browsers. ⌘P and Ctrl+P downloaded the PDF before. A page that is not Letter or A4, such as an envelope, names the paper to load.

### Changed

- **Quillmark App's head is quieter.** Copy link and Print are words alone, and Download is outlined where it was filled, so `--qm-accent` no longer colors it. The site's `description` shows on hovering its name, and in the ⋯ menu on a phone, where it stood under the name.
- **A document can be named before its first edit**, and an unnamed one goes by its template's name, where it went by the day it was made.
- **Quillmark App says "template" where it said "form"**, in its messages and to a screen reader.
- **On a phone, Download stands beside the finished page**, where it was only in the ⋯ menu.
- **A failure of the preview is said in plain words**, above the pages rather than over them.
- **`quillmark init` lays a letter from Mark Downscott of Birdorbs Paper Company.** The example is about a thermostat; the fields and the page are the same.

### Fixed

- **A field that needs fixing is said beside the page, and no longer goes out as its old value.** A date such as February 31 turned its field red while the page, the PDF and a copied link kept the date before it, unsaid. The page now says "1 field needs fixing", and pressing that, Download, Print or Copy link goes to the field.
- **An empty table's Add no longer touches the edge of a phone's screen.**
- **Quillmark App keeps what was typed just before a reload or a close.** A page closed or reloaded within half a second of a keystroke lost what was typed since the last save, and typing without a pause was not saved until it paused. A number, an equation or a note still being typed as the page closes is saved too.
- **A document the browser had no room to save is no longer dropped by opening another.** The tab holds it, the drawer lists it, the head names it, and it is saved once there is room.
- **Saving recovers from a storage connection the browser dropped.** Every save after it was refused until a reload.
- **What is typed while `serve --watch` repacks stays.** An edit made while the page fetched the new quills was dropped, and two repacks close together put the example back in the document's place.
- **Typing in a long document no longer waits for the page.** Quillmark App lays the page out in a Web Worker, so a key lands while it compiles. A site that sets a Content-Security-Policy must allow `worker-src 'self'`. The page `build --single-file` writes still compiles as it did, since a file opened from disk can start no Worker.
- **The keyboard keeps its place when a document opens or goes.** Opening, starting or duplicating a document moves the focus to the editor, and deleting one moves it to the next row, where each sent a keyboard back to the top of the page. Picking the document already open moves it there too.
- **A screen reader hears the app's messages**, such as "Link copied", "Not saved" and the reason a page did not compile, and a message with a button stays while the pointer or the focus is on it.

## v0.207.0 - 2026-12-23

`quillmark` carries `@quillmark/wasm` 0.154.2, so a body holds figures, citations and cross-references, and `adopt` turns a PDF form into a quill. A document this release saves does not open in an earlier one, and a script that reads `--json` has two keys to rename.

### Breaking

- **The engine is `@quillmark/wasm` 0.154.2.** A `Quill.yaml` key left blank fails the load as `quill::blank_key`, a nested field key must be `snake_case`, and a syntax error in a plate is `typst::compile`. Run `quillmark check` on each quill. The engine's [migration guide](https://github.com/birdorbs/quillmark/blob/main/docs/migrations/0.153-to-0.154.md) has the rest.
- **A document is saved under a newer storage version.** A `.quillmark.json` or a link this release makes does not open in an earlier one. Every earlier file and link opens here.
- **The `--json` report renames two keys.** A diagnostic's `col` is `column`, and `check --regions` lists each coarse field as `{field, coveredBy}` rather than a pair.
- **A render deletes no files.** One that wrote PNG or SVG pages to `fig.png` deleted `fig-2.png` and any other file numbered like its pages. It now leaves them and names them on stderr, so a script reads the paths `render` prints rather than a pattern. An output that is the document, one of its images or a `--font` is refused, where it was overwritten.
- **`build` and `pack` refuse an `-o` at or under `quills/`**, and one that reaches the source or the working directory through a link, `--empty-out-dir` or not.
- **`docs` has fewer, shorter pages.** `docs card-yaml`, `docs editor-regions` and `docs diagnostic-codes` exit 2 and name where each went: `markdown-syntax`, `typst-backend` and GitHub.
- **`skill/scripts/form-to-quill.mjs` is gone**, for `quillmark adopt form.pdf`.
- **Output a script may read has changed.** Every diagnostic opens `error:` or `warning:`, where the engine's opened `[ERROR]` or `[WARN]`. `build`, `pack`, `init` and `adopt` print `wrote <path>` or the quill and a path relative to the working directory, where they printed `quillmark <verb>:` and an absolute path. `serve` prints `serving <url>`. `render` still prints the path alone.
- **`check --json` counts `app.yaml`.** `checked` gains an entry for it where the file exists, and its diagnostic comes last.
- **A `Quill.yaml` outside `quills/<name>/<x.y.z>/` warns as `quill_skipped`**, so `check --strict` fails on a folder holding one, where the file was passed over in silence.
- **`init quills/<name>` and `adopt … -o quills/<name>` lay `quills/<name>/0.1.0/`**, where they laid the quill in `quills/<name>/` itself. `adopt … -o <name>/<x.y.z>` takes the name and the version from the path. Under either verb a folder whose name a quill cannot carry, such as `quills/my-memo`, exits 2, unless `adopt` is given `--name`.
- **A PDF form opens in the editor beside its page**, as every other quill does, where its page took the typing in its boxes and no editor showed. A click on the page goes to the field, and on a phone the head's switch shows the page. Documents, links and downloads are as they were.
- **The app's menu says Download editable copy**, where it said Save as file, and Open original, where it said Open as sent. A test or a guide that names either is stale.

### New

- **Links on the page work in Quillmark App.** A contents entry, a reference or a footnote's mark goes to where it leads, and a click on a web, mail or phone link shows its address with **Open** and, where the editor holds its text, **Edit text**.
- **Equations draw typeset in the form.** They read as their TeX between dollars. The page fetches the drawing code and its fonts the first time a document shows an equation, and the single file carries them.
- **A body holds what a paper needs:** captioned figures, labels, cross-references, citations of a `bibliography` field, superscripts and subscripts. An equation stands in a one-line field, a table cell or a footnote. A `number` or `integer` field takes `min` and `max`, and a render that refuses a value reports every invalid value in the document.
- **`adopt` makes a PDF form an acroform quill.** `quillmark adopt form.pdf` reads a fillable or pure XFA form and lays `Quill.yaml`, `Form.yaml` and `form.pdf` in a new directory named after the file, or where `-o` names. It prints what the form became and each thing it substituted or could not carry, and writes nothing unless the quill renders. It needs nothing installed beside quillmark.
- **`quillmark schema [<quill>]` prints the quill's authoring schema**, the JSON Schema of its fields and card kinds, so an agent reads it, writes a document and runs `check`.
- **`web.documents: false` in `app.yaml` makes an app that keeps nothing**, for a public demo or a shared computer. The head offers the forms in a picker, and a reload starts from the example. It is `true` by default, which changes nothing.
- **The `--json` report names the field at fault.** A diagnostic carries `path`, the field, card or body it is about, and `args`, the values its message quotes.
- **The app says when a document is not saved.** Where the browser refuses a save, as a full store does, the head says so and offers the document as a file, the next edit tries again, and the page asks before it closes.

### Fixed

- **`init` and `adopt` lay a new quill where a `quills/` folder reads it.** `init quills/memo` and `adopt form.pdf -o quills/memo` lay `quills/memo/0.1.0/`, and so does either run inside `quills/`. `adopt … -o quills/leave/0.2.0` takes the name and version from the path, as `init` does, and `--name` still wins. A project adopted where it stands stays there, and in `My-Thesis/1.2.0/` is named `my_thesis`, at `1.2.0`. `check`, `build`, `pack` and `serve` warn of a `Quill.yaml` in `quills/` outside a version directory, which `check --strict` fails on. Both verbs' next step after a new quill or form is `serve <quill> --watch --open`, and a Typst project with no fields is pointed at `docs wrapping-typst-templates`.
- **`check` reports each cause once, and counts `app.yaml`.** Documents of a quill that fail for one cause share one line; `--json` still lists each. A working directory's `app.yaml` is an item of its own, in the total and in `--json`'s `checked`. `check` gives the same hints as `render` for a missing font or package.
- **A broken `Quill.yaml` is named by its line under `serve --watch`, `pack` and `build`**, as `Quill.yaml:38:4: …`, where a lone quill was said to have no name.
- **Shorter, plainer output.** Every diagnostic opens `error:` or `warning:`, where the engine's opened `[ERROR]` or `[WARN]`. `build`, `pack`, `init` and `adopt` print paths from the working directory, without the verb's name. A missing file, a directory given as a file and a taken port say so in words. `--help` fits a screen, and `docs` lists titles in groups and prints a page without its copy stamp.
- **A link that does not open says so over a returning reader's document**, where a damaged link opened their last document without a word, and an address naming another form, as `?quill=invoice`, opens that form in a tab that already holds a document.
- **The app says one thing at a time.** **Copy link** confirms in a toast at every width, and says where the link is when the browser refuses the clipboard. A value a field refuses is explained on the field, and the preview says how many fields to fix. A document open in another tab says so beside **Edit here**.
- **Save as file is Download editable copy**, beside Download PDF and Download Word, and writes the same `.quillmark.json`. **Open as sent** is **Open original**.
- **On a phone the form keeps a gutter**, a table of its own running to the screen's edges over it, and the head keeps one row while a document opens.
- **A damaged document link is refused.** About one wrong character in ten in a link opened a valid document with other words in it. **Copy link** and `POST /api/link` now write the document's digest beside it as `&id=`, and the app refuses a link whose document does not match. Links already sent carry no `id` and open as they did.
- **A document link that unpacks past 16 MB is refused**, where a link of about 1 MB could unpack to 1 GB and end the tab.
- **The app keeps saving where another document does not open.** A link or a drawer row that does not open leaves the document on screen as it was, where what was typed into it afterwards was lost.
- **A document opens from the drawer as it was last saved**, where one another tab had saved since opened as listed, and the next edit wrote over the other tab's. Duplicate and Undo take the saved one too, and following a link to the document on screen no longer makes it read only.
- **A request to the API is never taken for an answer.** A JSON body carrying `status` and `body` was sent back as the server's response, so a page `api.cors_origins` admits could have the app's own origin serve its HTML.
- **`serve` caps what a request can cost it.** One nested more than 256 levels deep is refused with a 400, where a few of about 8 KB ended the server. One whose body would take the requests in hand past two of `limits.request_bytes` for each worker is answered `503`. One whose client left while it waited is dropped, one that did not reach a worker that stopped goes to the next, and a worker the system kills while idle is replaced.
- **`serve` exits when its port is taken**, where it printed the error and hung, and **`--watch` follows a `quills/` folder that is moved away and back**, as a branch switch does.
- **`check --regions` renders a document with its images**, where it warned `image::missing` for each, and so failed under `--strict`.
- **`build` deletes nothing beside its output**, where it cleared whatever stood at `<out>.quiver`.
- **`adopt` tops up a quill whose plate reads its data through `quillmark-helper`**, as `init`'s does, where it refused it as a workspace export.
- **Picking another quill on the author's page while a field has focus** no longer logs an error to the console.

## v0.206.0 - 2026-12-22

**A PDF form is filled on its page alone.** The app's body for an `acroform` quill is `<Fill>`, with no editor beside it and no pane switch: a box on the page takes typing, a tick or a pick, and the document is kept from its first answer as an edit keeps it. A document another tab holds shows the page without boxes. A Typst quill opens as before, the editor beside the preview.

**The Documents button leads the head, and the undo line holds one row.** Where `app.yaml` names the site, the Documents button stands at the head's start, over the edge its drawer opens from, rather than after the site's name. **Edit here**, in a tab showing a document another tab is editing, matches the head's other verbs. The deleted document's undo line no longer wraps on a phone, and the document's name field in a phone's head stands at the touch floor rather than 6px over it.

**The app's chrome is tighter and closes where it is expected to.** The head is 17px shorter on every screen. The documents drawer closes on a press outside it, and Escape returns focus to the Documents button. Edit source's buttons stand at the head's control height, the touch floor on a phone, with Apply filled at the row's end, and its title shows the quill's reference as written rather than in capitals. A quill that fails to open shows a compiler's message with its lines and columns kept.

**The app keeps the pictures a reader adds.** An `image` field takes a PNG or JPEG through its picker, with alt text beside it, and a picture pasted into a block text field lands in the text; the page keeps each in the browser beside its documents, and the preview, Download PDF and Download Word draw it. A picture over 10 MB or of another type is refused by a line in the head. A link and a saved `.quillmark.json` carry the picture's name, not the picture, so another browser draws it as missing. The author's page under `serve --watch` keeps a picture for the tab.

**`quillmark` carries `@quillmark/wasm` 0.153.0.** A PDF form quill declares only what a box takes as typed text: one that declares a card kind, a `body:`, a `richtext` or `datetime` field, or an array of anything but one-line `text` or records fails to load, as `quill::card_kinds_unsupported`, `quill::body_unsupported` or `quill::untypable_field`; declare each box's field under `main`, as `text` or `date`. `check` warns `acroform::field_without_box` for each schema field of such a quill that no box on the form binds, which fails under `--strict`. A document is saved under a newer storage version, so a `.quillmark.json` or a link this release makes does not open in an earlier one; every earlier file and link opens here. A 16-bit picture counts twice an 8-bit one of its size against the image budget, 200 MB decoded each and 800 MB a render. A multiline form value ends a line after a hyphen between words and after an en or em dash.

**`form-to-quill.mjs` sets a pure XFA form's captions where its template puts them.** A caption that just fits its box stays on one line, level with the captions in its row, where pdf.js's own measure broke it and the converter centred it in a box two lines tall; a growable caption is held to its template's least height; and a font size is read back as the template declares it, as 9.1pt where it read 9.101pt and broke a footer that fits.

**A converted pure XFA form's captions sit where its template puts them.** A caption that just fits its box stays on one line, level with the captions in its row, where pdf.js's own measure broke it and the converter centred it in a box two lines tall; a growable caption is held to its template's least height; and a font size is read back as the template declares it, as 9.1pt where it read 9.101pt and broke a footer that fits.

**A converted pure XFA form draws what the form shows, and what it cannot carry is listed.** Check boxes and radio buttons get a box or a ring, shaded boxes keep their fill, text keeps its colour, underline, superscript, letter spacing and justification, a paragraph keeps its margins, indent and spacing, and turned text is turned. A subform pdf.js leaves unwrapped follows the content before it, where it was drawn over it. The Times New Roman stand-in embeds as a font Poppler, MuPDF and PDFium read. A read-only field's value is drawn as fixed text, a signature field becomes a signature box, and a character the stand-in face lacks is left out and named.

**The converter converts fillable forms it refused or broke.** A background keeps its links with an inline `/Annots`; a widget with no size or off its page is left out and named; a field whose annotation sets no flags is kept; fields with no name are each their own; no field is keyed `body`; and a form whose fields are all left out is told why. A field's default value becomes its `default`, a caption becomes its `title` with the tooltip kept as `description`, a comb field keeps its dividers, a lone radio button is a boolean, fields read in rows left to right, and keys that collide take the words that tell them apart. List boxes, multi-select lists, and read-only, required, password, comb and aligned fields are listed with what they became.

**quillmark carries the PDF packages its converter and the skill's PDF scripts use**: the parts of pdf.js, pdf-lib and fontkit they reach, bundled into about 3 MB in `dist/pdf/`, and Carlito's Latin faces, each with its licence. The install line the scripts printed is gone; the README page installs quillmark alone.

**`compare.mjs` skips images a form field draws**, so a button's icon does not fail the comparison of a converted form, and the install line a script prints names `quillmark`, where running it removed the package.

## v0.205.0 - 2026-12-17

**`quillmark` carries `@quillmark/wasm` 0.151.0.** A render holds at most 2 GiB and fails as `runtime::backend_trapped` past it; a PDF that is not PDF/UA-1 warns once however many places fall short; a type mismatch's hint names a schema type, `text` for a string; an unknown font family's hint names the families the plate can name; and `render -o x.docx` takes the document's title, author, description and keywords, and Word's `Title` style for `title()`.

**`docs` carries quillmark.dev's pages on building a quill and running the app**, copied from the site's source when the release is cut: the Quill.yaml, Typst and PDF form references, Creating Quills, Wrap a Typst Template, versioning, editor regions, Markdown syntax, card YAML, diagnostic codes and the four app pages. `npx quillmark docs` lists each with its description. The `from-typst`, `quill-yaml` and `plate-patterns` pages, and the `serve`, `api`, `app-yaml` and `app-css` sections of the README, are gone: their content is on those pages, and each old name is refused with the page that now holds it, as `docs from-typst` names `wrapping-typst-templates`. The README's app sections point to the site.

**The help and the package description say what the CLI is for in plain words**: build fill-in document forms, render them to PDF or Word, and serve them as an app.

**`adopt` names `NODE_USE_ENV_PROXY=1` when it cannot reach Typst Universe and `HTTPS_PROXY` is set**, since Node's fetch goes through the proxy only with it, from Node 22.21.

**`serve`'s `strict` refusal counts errors and warnings apart**, as `finds 3 errors and 2 warnings in the document`, where it called every diagnostic a warning.

**A `quills/` folder that holds no quill is refused by where the quill belongs.** A `Quill.yaml` one directory short of its version, as `quills/memo/Quill.yaml`, is named with the directory it moves to, `quills/memo/0.1.0/`, by `check`, `serve`, `build` and `pack`, named or found by the walk up, where they said there was no `quills/` here or no quills to serve. Naming the `quills/` folder itself names the directory holding it, and naming `quills/<name>` names one of its versions, where a bare word that named no quill suggested `./<word>`, which was refused in turn. The help says a verb takes a directory holding `quills/`.

**`check <name>` names the version it checked**, as `pass  letter@0.1.0`, where it printed the name as typed.

**`adopt` starts a quill at `0.1.0`, the version `init` writes,** where it wrote the draft `0.0.1`, so `serve`, `build` and `pack` serve and deploy an adopted quill without `--drafts`. The `make-quill` page and `init --help` start a quill at `0.1.0` too, and drafts are explained once, beside `--drafts` in the README's deploy section.

**`build` and `pack -o` clear only a directory quillmark wrote.** Each leaves a `.quillmark-output` file in the directory it writes, and the next run clears a directory that is missing, empty or holds that file, or that an earlier quillmark built or packed; any other is refused with exit code `2`, naming what it holds and `--empty-out-dir`, which clears it anyway. The filesystem root, a directory holding your home directory and a repository's root are refused even with it. `build --single-file` is held to the same rule.

**`init` lays a one-page letter to build from.** The starter is three fields and a body, in a plate of about twenty lines, and comments in `Quill.yaml` and `plate.typ` say what the plate, the blank form and the example are; it replaced a styled letter of a hundred lines with cards and enclosures.

**A version that is not served opens the newest of its quill, and the app says so.** A `?quill=` link or a document pinned to a version that is not here, such as a draft a build left out, opens the newest version of the same quill with a line naming both, where a link opened the first quill and a document switched without a word.

**`init quills/<name>/<x.y.z>` lays the quill that path names.** A directory named for a version takes its name from the directory above and its version from its own, so `init quills/memo/0.0.1` lays the draft `memo@0.0.1` that the folder's `check` passes, where it laid `project_0_0_1@0.1.0`; a `<name>` that is not snake_case is refused before anything is written. The docs README gives the command for starting a quill in a `quills/` folder.

**`serve --watch` stays up through a save after a render.** A repack after the first render replaced the render worker without end, thousands of processes in seconds, and the server answered nothing, `/healthz` included, and ignored Ctrl-C until killed. A repack now replaces the worker once; a quill that does not load is left out of the API without keeping the worker from starting, and a request that finds no worker able to start is answered `503 no_workers` rather than held.

**`serve --watch` repacks only on a change to the quills.** It watches a `quills/` folder's `quills/`, or the lone quill's directory, less each quill's `out/`, so a log, a `dist/` or anything else written beside them no longer repacks it.

**`npx quillmark docs make-quill` prints the method for building a quill from example documents**, the steps the Claude Code plugin's `make-quill` skill now reads from it, so an agent outside Claude Code has them too.

**`serve`, `build` and `pack` say which drafts they leave out of a `quills/` folder.** Beside the quills they pack, each warns on stderr, naming the versions below `0.1.0` it left out and `--drafts`, and `build` and `pack` carry the warning in their `--json` reports. Where every version is a draft, each refuses rather than serving or writing an app with no quill, before `build` clears the last deploy; the refusal counts the drafts and names `--drafts`, and `serve`'s names `--watch` too. The README's GitHub Pages workflow sets up Node 22, the version `engines` admits.

**`build --single-file` writes the app as one page that opens from disk.** `index.html` alone carries the client, the quills, the fonts and the wasm, so a person with no server opens it by a double-click; it keeps documents in the browser as the served app does and offers no Copy link, since a page on disk has no address to send.

**The README says `dist/` is served, not opened,** with the command that serves it on this machine, and links the native `qmcli`'s install section, the way to render without Node.

**`form-to-quill.mjs` makes a PDF form an acroform quill.** The skill's new script reads a fillable or pure XFA form and writes `quills/<name>/0.1.0/`: a `Quill.yaml` field for each form field, typed from it (text with its length and lines, a checkbox as a boolean, a list or a radio group as an enum, its tooltip or caption as the description), a `Form.yaml` placing each, and `form.pdf`, the form's own pages with their fields taken off or, for a pure XFA form, its template's layout drawn with Carlito for Calibri and the font suite's metric twins for the rest. It prints what it substituted and what it could not carry over, then the commands that render and compare the quill. `docs make-quill` sends every PDF form to it. It needs pdf-lib, `@pdf-lib/fontkit` and `@fontsource/carlito` beside pdfjs-dist, all on the README's one install line.

**The skill's PDF scripts read a pure XFA form from its template.** A pure XFA form's one drawn page is the placeholder a viewer without XFA shows, so `compare.mjs` reads the form from its template's layout, as `form-to-quill.mjs` draws it, and `intake.mjs` refuses it with the command that converts it. `intake.mjs` measures a PDF with fillable fields and says on stderr how many it has, with the same command.

**`build`, `pack` and `serve` warn about a `Quiver.yaml` beside `quills/`**, as `check` did: nothing reads it, and the warning says it can be deleted. `build` and `pack` carry it in their `--json` reports.

## v0.204.0 - 2026-12-15

Issues go to [birdorbs/quillmark](https://github.com/birdorbs/quillmark/issues), which `package.json`'s `bugs` names.

**`quillmark studio` is `quillmark serve --watch`.** `serve -w` repacks and reloads the page on every save, packs drafts, shows the author's controls, and leaves a quill that does not load out with its diagnostics rather than stopping, as `studio` did, on `serve`'s port, `4175`, and under every `serve` flag and `app.yaml` key. `quillmark studio` fails with a line naming it.

**The app's head carries the deployer's links.** `web.links` in `app.yaml` maps labels to `https://` addresses, which `serve` and `build` draw past the verbs, and among the ⋮ menu's rows on a phone, so a public deploy can point at its source or its docs. Any other address is refused.

**The app marks the field with the focus on the page.** A bar stands in the page's margin beside the active field's value until the focus leaves the editor, and a mouse resting on the page tints the field a click there would land in.

## v0.203.0 - 2026-12-15

**The app keeps the reader's documents.** A document is kept in the browser from its first edit, whatever it opened from, and a reload returns to it; a new visit opens the last-edited one. The documents button opens the drawer: **New** lists the forms, and each document's ⋯ holds Duplicate and Delete, with Undo. **Copy link** carries the whole document in the link's `#doc=` fragment, with its name beside as `&name=`, and the same link opens the reader's edited copy again, with **Open as sent** beside it. Deleting the document on screen opens the next one, and Undo opens it again. One tab edits a document at a time, and another shows **Edit here**. Leaving no longer asks first, except where the browser would not keep the document.

**The app saves a document as a file and opens one back.** **Save as file**, under Download PDF's caret and among the ⋮ menu's rows, writes the document as `<name>.quillmark.json`, the same stored document a link carries, so a reader's work outlives a browser that clears the drawer. **Open file** in the drawer, or a file dropped on the page, opens it again and keeps it at once, landing a version no longer served on the newest; a file that does not parse, or is for a form the site does not serve, is refused by a line naming it. Studio offers neither.

**The app's head names the document.** A kept document's name is the head's title, with its form before it as a crumb; a form is chosen in the drawer's New rather than from a picker in the head. A form is named by its `main.title`, else its name in words, never its description, which New shows beside it. **Download PDF** carries the other formats under its caret, and ⌘P or Ctrl+P downloads the PDF rather than printing the page. A named document downloads under its name, and the tab's title carries it; Enter or Escape ends editing the name. The head shows the site's name only where `app.yaml` gives one, in the meta ink so the document's name is the line's one title; the directory's name is the tab's title alone. An empty drawer says the site's name and that documents are kept in this browser. On a phone the form runs to the screen's edges. Studio's head is drawn the same way, the quill's title where the document's name stands and its name and version beside it.

**The starter letter declares a title**, `Letter`.

**The app opens a quill on its example.** `serve` and `build` open each quill on its example document, every field filled with its `example:`, where they opened the blank form, so a first visitor sees what the form is for and what it prints. A quill that declares no example opens on its blank form as before.

**`quillmark serve` runs the app over the quills.** In a quill or a `quills/` folder, `npx quillmark serve` packs the quills once, loads every one, and serves the web page where people pick a quill, fill in the form and download it, on `127.0.0.1:4175`; it needs no build and no config. The page opens each quill on its example and hides studio's author controls. Every answer carries `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin`. A quill that does not load stops the start. On any address but this machine it warns that there is no authentication, and it answers only the names `allow_hosts` lists.

**`serve` answers a REST API, with no rate limit.** `GET /api/quills` and `GET /api/quills/{ref}` list the quills and give each one's document schema, blank form and example; `POST /api/validate` holds a document to its quill and `POST /api/render` renders it to PDF, Word, PNG or SVG, as the file's bytes, with `X-Quillmark-Warnings`, or as JSON. `GET /api/openapi.json` describes all four, every status and both request forms, and carries each quill's document schema as a component named by the quill, with its example as a request example. Each validate and render runs in a child process behind a bounded queue, with the limits `app.yaml` sets, so a document that exhausts the engine costs that process and not the server. `studio` answers the same API over the drafts. A call from a browser page at another origin is refused unless `api.cors_origins` lists it, and how often one caller may ask is the proxy's to decide. A full queue answers `503` with `Retry-After: 1`, a body past `limits.request_bytes` a `413` before the connection closes, and each API request prints one line.

**`app.yaml` and `app.css` configure the app.** `app.yaml` beside `quills/`, or the file `--config` names, sets the app's name and description, which quills, `drafts`, the address, the names it answers and the web page's switches, and refuses a key it does not know. `app.css` themes the page through the `--qm-*` dials and `color-scheme` on `:root`, and any other rule, an `@import` or a `url()` is refused by line. `studio`, `serve` and `build` read both, and neither may sit inside a quill.

**A site `build` lays hides the author controls.** Edit source, the Examples switch and the wasm stamp are gone from a deployed page; `web.author_controls: true` in `app.yaml` restores them, and `studio` shows them always. `?quill=` links and the API take the quill's name.

**The app has one head, and studio wears it too.** **Download PDF** is the one filled button, in the theme's accent or else the ink. Studio's head adds its mark, the quill picker, the wasm stamp, **Examples** and **Edit source**. The head is one row at every width and reads in the page's sans face. On a phone a pencil and eye switch flips between the form and the preview, and every other button moves into a ⋮ menu, so the form starts under one band. An empty body ghosts its `body.description` from `Quill.yaml` where it has one. A `?quill=` link naming no served quill says so instead of opening another form silently. An unnamed document downloads as the API names it, `invoice-0.1.0.pdf`, where it was `invoice@0.1.0.pdf`. The page carries a favicon and `og:title` and `og:description` for link previews.

**`serve` compresses the page's assets.** The engine, the bundle and the fonts go out as brotli or gzip, as the browser admits, so a first visit is about 12 MB where it was 40.

**The API takes a Markdown document as the body, and says what is wrong with `pages`.** `POST /api/validate` and `/api/render` take `text/markdown`, with `quill`, `format`, `pages` and the rest as query parameters. `pages` with PDF or Word, empty, repeated or past the last page is a `400` with `serve::pages_invalid`, where it was three different answers. `list_quills` and `get_quill` carry a quill's `title`. The OpenAPI document is titled with the app's name and description, says what a validate `200` means, and carries an example request made from a served quill. `name@1` names the fix, `name@1.0`, in its hint; `GET /api/quills/` is a `404`; and each request's log line starts with its time and the address it came from.

**The API makes a link that opens a document in the app, and can refuse a warning.** `POST /api/link` takes a document and answers a `url` whose `#doc=` fragment opens it in the web page, named as `name` says, for a person to review, finish and download, with the diagnostics validate would give; a document with errors still makes one. `strict: true` on validate and render refuses a document that draws any warning, a misspelled field among them, as `serve::strict_refused` from render and `ok: false` from validate. A render's diagnostics and `X-Quillmark-Warnings` no longer count the quill's own warnings, which only its author can fix.

**`check` holds the working directory's `app.yaml` and `app.css` to what `serve` refuses, finds a document's quill from the working directory, and fails `--strict` on every warning it prints.** A bad config or theme fails as `check::app_invalid`; `check ../my.md` inside the quill the document names checks it; a folder-level warning such as `check::quiver_yaml_unread` fails `--strict`, where it passed. A bad `app.yaml` or `app.css` exits `2`, and without the `--help` pointer.

**`preview` is gone, and `studio.json` with it.** `quillmark preview` fails naming `quillmark serve`. The site's name is stamped into the laid `index.html`, from `app.yaml`'s `name` and `description`, else the directory's name; a `package.json` beside the quills no longer names it. `build` lays `app.css` beside the page, empty without a theme, and its help says `serve` needs no build.

**`studio` is the app with the author's controls.** It is the same server and page as `serve`, with drafts, a repack on save, Edit source, the Examples switch and the wasm stamp. `quillmark --help` groups the verbs as making a quill, proving it, running an app and handing it off.

**`check` on a quill is the engine's own check.** It runs `Engine.check`, the judgment the native `qmcli check` makes, so the two tools give one verdict on a quill; the shared grammar's cases run against `quillmark` in its own suite.

**The `quillkit` and `quillmark-cli` packages are retired.** Their last releases stay on npm and still run `quillmark`, but neither gets another release: run `npx quillmark`, and replace either name with `quillmark` in `devDependencies`.

## v0.202.0 - 2026-12-11

**`init` lays a letter that answers its first edit.** The starter prints on cream paper under a letterhead that sets the sender's name in spaced capitals over a thick and a thin rule, with a `tagline` beneath it. It signs the name again in thin italic, tints with the `ink` picked, counts its `enclosures`, prints a second postscript as P.P.S., and numbers its pages past the first. A `>` quote in the body stands indented in italic and a `#` heading prints as a subtitle. It bundles no font.

**`quillmark --help` asks for a GitHub star** in one line above its example.

**`render` reads a document's images from the files beside it.** An image's `src` names a file by a relative path inside the document's directory, or the one `--attachments <dir>` names, as the native `qmcli render` reads it; a `src` is an attachment key, so one that climbs out or is absolute warns `image::invalid_key`, and one that follows a link out reads nothing and warns `image::missing`, its hint naming where it looked. The example and the blank form read none.

**Word export follows Typst's layout more closely.** `quillmark` carries `@quillmark/wasm` 0.150.0: in `render -o x.docx` fill-in lines and dot leaders are tabs with a leader, rules are paragraph borders, shapes are anchored to their paragraphs, run-in headings use Word's style separator, line numbers are Word's own, gradient and texture fills carry over, and an SVG picture keeps a PNG fallback. Word no longer hyphenates on its own; only the optional hyphens Typst set are carried.

## v0.201.0 - 2026-12-05

**Word export places more as Typst does.** `quillmark` carries `@quillmark/wasm` 0.148.0: in `render -o x.docx` a picture after text starts below that line, a negative space Word cannot hold is taken from the next gap, a wide block keeps its overhang, a columns block is its own section, a cell keeps its vertical alignment, and a fractional spacing is left out rather than frozen at one height. A plate importing an `@preview` package the quill does not vendor fails as `typst::package_not_found`.

**`quill.exclude` says what a quill's directory holds that is not the quill.** List gitignore patterns under `quill.exclude` in `Quill.yaml` and every verb leaves those files out, never reading them, and a plate that reads one is told which pattern excludes it. A first `adopt` of a folder holding a file too large for a quill names the file and its size and says to move it out, exiting `2`, as a `--name` other than an adopted quill's now does. `render` with no `-o` inside a quill writes into its `out/`, where it wrote beside the quill, so `adopt` suggests `render -f docx`, which writes `out/<name>.docx` and adds nothing to the quill.

**`pack` and `build` write into a quill's `out/`.** Run inside a lone quill, `pack` writes `out/<name>-<version>.quill` and `build` lays `out/dist/`, where `pack` wrote beside the quill and `build` asked for `-o`. `out/` at a quill's root is never part of the quill, so neither is packed with it. `pack` prints how many files it packed and their size.

**Every verb reads a quill as `pack` does.** `render`, `check` and `adopt` read a quill's directory through `@quillmark/quiver`'s walk, so they leave out `target/`, `out/` and `.gitignore` as a pack does, pass over a symlink as the engine does, and refuse a file over 32 MiB, or a tree past 64 MiB or 2048 files, naming the file, where a large file once stalled the engine.

**`adopt` runs again on a quill it made.** Run `npx quillmark adopt` with no file after the plate imports another `@preview` package or sets text in another Typst face, and it vendors what is missing into `packages/` and `assets/fonts/`. It reads the plate and name from `Quill.yaml` and never rewrites it, fetches no package already vendored, and clears and removes nothing, so fonts and packages laid by hand stay. A directory holding `Quill.yaml` is no longer refused; one holding `packages/` and no `Quill.yaml` still is.

**`render` says how to supply what a quill lacks.** A family the plate sets text in and nothing supplies warns with a hint naming `npx quillmark adopt <quill>` where adopt carries it, and the quill's `assets/fonts/` where it does not. An import of a `@preview` package the quill does not vendor gets the same `adopt` hint once `@quillmark/wasm` reports it as `typst::package_not_found`. `render` still fetches nothing.

**Help and errors say what you need and stop.** A mistyped command prints its one line and `Run npx quillmark <verb> --help for its options.` rather than the whole grammar. `quillmark --help` lists each verb with what it does, grouped as making, working on and publishing a quill, and each verb's `--help` lists its arguments and options one a line with their defaults and examples. A mistyped verb is answered with the nearest one, and `compile` names `render` and `adopt`.

**Errors use your words and your paths.** A flag is named as you typed it (`-o takes a value`), a document as you typed it, and a failed render of a quill with no fields names its plate, `src/main.typ does not compile`, where it said `blank does not render`. Diagnostic locations in text are relative to the working directory, `src/main.typ:5:10` where they were `main.typ:5:10`; `--json` reports are unchanged. `check` renders a quill with no fields once, so one broken line is one failure. `render` in a Typst project not yet adopted, or on a `.typ` file, names `npx quillmark adopt main.typ`, and `-o paper.doc` names `-o paper.docx`.

**`adopt` and `help` refuse a mistyped command as one.** `adopt` naming a file that does not exist, a file that is not `.typ`, or nothing outside a quill exits 2 rather than 1, and a Markdown file is refused before anything is read rather than taken as the main file. `quillmark help <verb>` naming no verb is the unknown-verb error, exit 2, rather than the full help.

**`render` and `check` print a repeated warning once.** Warnings sharing a code and message print as the first of them with how many there were, so a paper with seven equations prints one `typst::pdf_ua` warning and `7 times` where it printed seven. `--json` still reports each one with its location.

**`quillmark --help` is about quills of every kind.** Its first line reads "make, render and publish quills, the forms people fill in and render to PDF or Word", since the CLI renders, checks and packs acroform quills as well as Typst ones, and it ends with the Typst path as its example, `quillmark adopt main.typ` then `quillmark render -f docx`. The package description and README say the same.

**Three refusals name the right thing.** `adopt` with no file in a Typst project names the command to run, `` `npx quillmark adopt main.typ` ``, as `render` there does. `render -o <directory>` says the directory is one and names a file in it, where it said the name carries no format. An unknown verb with `--help` is refused with exit 2, as it is without, where it printed the full help and exited 0.

**The plugin's `wrap-typst` skill wraps every template.** A paper or a thesis becomes a form as a letter does, its title block the fields and its prose the body, and goes on to the gate and studio, where the skill stopped once the Word file was handed over. Content Markdown has no form for, such as a figure with a reference or a bibliography, is left out of the body and reported.

## v0.200.3 - 2026-12-04

**Word export follows Typst's layout more closely.** `quillmark` carries `@quillmark/wasm` 0.147.2: in `render -o x.docx` Word kerns and hyphenates as Typst does, a numbered display equation is Word's own math with its number at the margin, tables keep their row heights, `hline`s, `vline`s and cell alignment, a page number in a header grid is a live field, an `h(1fr)` gap keeps what follows flush right, and an embedded font keeps only the characters the document shows, so a one-page paper in New Computer Modern is about 50 KB where it was 1.2 MB.

**A quill set in New Computer Modern embeds it in its Word file.** `adopt` carries the TrueType build of New Computer Modern from `@quillmark/fonts` in place of Typst's CFF faces, which Word does not embed, so `render -o x.docx` no longer warns `docx::font_not_embedded` for it and Word sets the text in it on a machine without the font. The PDF sets the same lines.

**`studio` and `preview` answer only localhost.** A request under any other hostname gets a 403 naming the flag that admits it: reaching the server through a forwarded port or a proxy now takes `--allow-host <name>`, which may be given more than once. A page on another site could otherwise read what the server serves.

## v0.200.2 - 2026-12-04

**`adopt` carries TeX Gyre Termes and TeX Gyre Cursor.** A Typst template that sets text in them, as IEEE papers do, now renders in them in its quill rather than in a fallback. `adopt` also carries a family whose absence the render reports, even where the pages do not change.

## v0.200.1 - 2026-12-03

**Word export keeps a sidebar where the PDF has it.** `quillmark` carries `@quillmark/wasm` 0.147.1: `render -o x.docx` draws a `page.background` in the page header behind the text, keeps a table cell's shapes and placed boxes in that cell, no longer holds a row back for a heading in one of its cells, draws a picture wider than its cell whole, and keeps a heading whose show rule underlines each wrapped line as one heading.

## v0.200.0 - 2026-12-03

**quillkit is `quillmark`.** The tool publishes as `quillmark` on npm and installs the `quillmark` command: `npx quillmark adopt main.typ`, `npx quillmark render -o paper.docx`. Its first release under the name is v0.200.0, above every engine release `quillmark` carried before. It carries the engine as `@quillmark/wasm`, and the native binary it shares `render` and `check` with is `quillmark-cli`. `quillkit` stays on npm as a shim that runs this tool after a one-line notice, so `npx quillkit …` keeps working.

**Breaking:** the `--json` report's own codes are `quillmark::usage` and `quillmark::failed`, where they were `quillkit::usage` and `quillkit::failed`. A project that installed the engine as `quillmark` drops that dependency for `@quillmark/wasm`, since `npx quillmark` otherwise finds the engine's package, which has no command.

**`render` leaves no page from an earlier, longer render.** A PNG or SVG render removes the numbered pages above its own count that an earlier render to the same `-o` wrote, and the unnumbered file where it now writes pages, or the numbered pages where it now writes one. Nothing else beside it is touched.

## v0.35.3 - 2026-12-03

**A PDF that is not PDF/UA-1 no longer prints an error.** quillkit carries `quillmark` 0.146.1: `render` of a quill whose template Typst cannot make PDF/UA-1 compliant warns `not PDF/UA-1: <reason>` where it printed "PDF/UA-1 error", though the PDF was written. A see-through fill behind text keeps its shade in Word, and a footnote that stands alone in its paragraph reaches Word.

## v0.35.2 - 2026-12-03

**Studio says why a form is empty.** Where `Quill.yaml` declares no field, no body and no card kind, as `adopt` leaves it, the form pane says so in place of an empty card, and points to `schema.main.fields`, the guide to wrapping a Typst template and `npx quillkit docs from-typst`.

**`pack -o` lays the directory it names.** A `.quill` named into a directory that does not exist is written there, as `render -o` writes, where it failed with `ENOENT`.

**`adopt` says what to do with a main file that reads above its own directory.** The quill is the main file's directory, so a project whose `src/main.typ` imports `../lib.typ` is still refused, and the refusal now ends with a line saying to move the main file up to the directory that holds everything it reads, or name a main file there, and adopt that.

## v0.35.1 - 2026-12-02

**`adopt @preview/<name>` needs no `-o`.** A Typst Universe template named with no directory is laid in a new one named after the quill, as `typst init` lays one, so `npx quillkit adopt @preview/charged-ieee` writes `charged_ieee/`.

## v0.35.0 - 2026-12-02

**A quill is a directory holding `Quill.yaml`, a `.quill` is one packed, and several live under `quills/<name>/<x.y.z>/`.** Every verb takes a quill's directory, a `.quill`, a directory holding `quills/`, a quill's name in the enclosing `quills/`, or nothing, and `check` and `render` take a document as before. Help, reports and messages say quill and `quills/` folder.

**`init` lays a lone quill.** Breaking: `Quill.yaml` and `plate.typ` in the directory, the quill named after it in snake_case, and nothing beside them: no `quills/`, no `package.json`, no `.gitignore`. It prints `npx quillkit studio --open` as the next step.

**`studio` replaces `serve`.** Breaking: `quillkit serve` fails naming `studio`. Studio opens on any target: a directory is watched and repacked on save, a `.quill` is served as it is, and a lone quill opens with nothing to pick. Each run packs into its own directory under the system's temp directory.

**`build` takes no target word.** Breaking: it always lays the studio site, on any target, into `dist/` at a `quills/` folder or in the working directory, and refuses a `dist/` it would lay inside a quill. `build quiver` fails naming `pack`, and `build studio` fails asking to drop the word.

**`pack` packs a quill or a `quills/` folder.** One quill becomes `<name>-<version>.quill` in the working directory, beside the quill when run inside it, or the file `-o` names; a `quills/` folder becomes `quiver.json` and a bundle per quill in the directory `-o` names, which it needs. `--drafts` and `--json` as `build` takes them.

**`docs` prints the reference for building a quill**, the pages under `skill/`, and lists them with where the scripts are when no page is named, so an agent reads them with `npx quillkit docs` and no install.

**`render` with no `-o` never writes into the quill.** Breaking: run from inside a quill, or for a document kept inside one, the file it would have written there lands beside the quill's directory, so packing the quill does not carry it. An explicit `-o` is written where it names, and `render --help` says so.

**`Quiver.yaml` is no longer read.** Breaking: a directory holding `quills/<name>/<x.y.z>/` is a folder of quills with nothing beside it, and a verb walking up from the working directory stops at a `quills/` only where one holds a quill. A `Quiver.yaml` left there is a warning from `check`, `check::quiver_yaml_unread`, and can be deleted. quillkit carries `@quillmark/quiver` 0.42, so a deploy is laid in format 4.

**Studio's head names the site after its `package.json`**: its `name` and `description`, or the directory's name where there is none. A deploy carries them as `studio.json` beside `quiver/`.

**quillkit carries `quillmark` 0.146.0.** Breaking: a card kind, `main` included, takes body prose only where its `Quill.yaml` declares `body:`, and `body.enabled` fails to load; `check` names each kind to fix ([0.145 → 0.146](https://github.com/birdorbs/quillmark/blob/main/docs/migrations/0.145-to-0.146.md)). A Word file of a two-column paper keeps its title across the columns, its references clickable and its headings numbered, and embeds the fonts it names, so `adopt` then `render -o paper.docx` no longer warns `docx::font_not_embedded` for a template's own font.

**The reference under `skill/` and the plugin's skills teach the body rule**: a kind declares `body:` where it carries prose, and leaves it out where it has none.

## v0.34.0 - 2026-12-02

**quillkit carries `quillmark` 0.145.1.** A Word file keeps what a Typst template prints where the engine read it differently: an equation a show rule renumbers, as the `equate` package does, is a picture; a placed picture that text is set over sits behind it; a paragraph that breaks into the next column stays in its column; a see-through fill stays see-through; and a heading a show rule sets in a block keeps its Heading style.

**`render` refuses what it would have guessed.** Breaking: an `-o` whose extension names no format needs `-f`, where it wrote a PDF, and a file given in the quill's place that is not a `.quill` bundle, such as `render main.typ`, exits `2` with a hint. `--output` spells `-o`.

**`adopt` says what it wrote into the project, and how much,** as one line naming `Quill.yaml`, `packages/` and `assets/fonts/` with their file counts and total size.

## v0.33.0 - 2026-12-02

**A quill stands alone.** Every verb acts on what it is given: a quill's directory or `.quill` file, a quiver's directory, a document, which finds its quill by its `$quill:` line, or a quill's name in the enclosing quiver. Given nothing, it acts on the quill or quiver the working directory is in, found by walking up. `npx quillkit adopt main.typ` then `npx quillkit render -o paper.docx` renders an adopted Typst project where it stands, and `adopt` prints that next step.

**`render` and `check` take the native `quillmark` grammar.** Breaking:

- `render`'s `-o` is a file whose extension picks the format, `-f` names a format where there is no `-o`, and `-o -` writes to stdout. Without `-o` the file lands beside the document, or in the working directory as `<quill>.<ext>`. `--seed` is `--blank`, `--png` and `--docx` are `-f` or the `-o` extension, `--example` is the default, and each old spelling fails naming its replacement. `--font`, `--today`, `--ppi`, `--title` and the `svg` format are new.
- `check` given a quill, or run inside one, checks that quill alone; given a quiver, every quill in it. A quill's empty document now renders beside its blank form and example. Given documents, `check` holds each to its quill's schema, and `--regions` reports the filled fields no click reaches.

**`--json` and exit codes on every verb that ends.** `init`, `adopt`, `check`, `render` and `build` print one object, `ok`, `files`, `diagnostics` and `next`, under `--json`, a refusal included. A verb exits `0` when done, `1` when the thing is wrong and `2` when the invocation is wrong, where it exited `1` for both. `adopt --json` carries `files` and `diagnostics` in place of `warnings`.

**`quillkit <verb> --help` prints that verb alone, and `quillkit --version` prints the version.** `serve` and `build` act on the enclosing quiver, run from anywhere inside it.

## v0.32.0 - 2026-12-01

**quillkit carries `quillmark` 0.144.0 in place of `@quillmark/wasm`.** The engine publishes under the name it carries on crates.io and PyPI; `carried.json` names it `quillmark`.

## v0.31.0 - 2026-12-01

**`quillkit adopt` makes a Typst project, or a Typst Universe template, a quill.** `adopt @preview/<name> -o <dir>` lays the template's own example project; `adopt main.typ` adopts a project where it stands. The project is kept as written under a `Quill.yaml` with no fields, each `@preview` package it imports is fetched from Typst Universe into `packages/`, and the fonts the Typst CLI carries are copied into `assets/fonts/` where the project sets text in them. Nothing is written unless the quill renders, and `--json` prints the report.

**`skill/from-typst.md` and the plugin's `wrap-typst` skill start from `quillkit adopt`,** in place of vendoring a template by hand.

**`skill/from-typst.md` is the reference for wrapping a Typst template as a quill.** It covers vendoring the template and its packages unchanged, rendering the template's own example as the reference, the field each kind of argument becomes, a CV's repeated entries as card kinds, what the Word file carries and what it warns about, and the rules that bite. The Claude Code plugin's `wrap-typst` skill follows it.

**The carried `@quillmark/wasm` is 0.143.0, and `@quillmark/fonts` 0.3.0.** Word export carries equations as editable Word equations and a tagged page number as a live page field, a plate reads any quill file outside `packages/`, and a link renders as a link only to an `http`, `https`, `mailto` or `tel` URL or a schemeless target.

**The README names the plugin's skill for example documents `/quillmark:make-quill`,** the name the plugin now gives it.

## v0.30.3 - 2026-12-01

**The carried `@quillmark/wasm` is 0.142.2.** Every read of a session throws once its render build has trapped, and Word export numbers nested lists correctly.

## v0.30.2 - 2026-12-01

**The README installs the Claude Code plugin with the commands Claude Code takes:** `/plugin marketplace add birdorbs/quillmark-js`, then `/plugin install quillmark@quillmark`.

**Studio says when the render engine has stopped.** After a render build traps, the strip over the preview says the engine stopped and the page needs a reload, where the preview went blank without a word, and a trap during an open no longer leaves the picker waiting on it.

**A studio download keeps its file readable until the browser has saved it.** The link it clicks is in the page for the click, and the file's address is let go a task later, since a browser can read the file after the click returns.

## v0.30.1 - 2026-11-30

**The carried `@quillmark/wasm` is 0.142.1.** A render build that traps stays trapped, so studio's preview stops at the first trap instead of compiling on a broken build.

## v0.30.0 - 2026-11-30

**Breaking: the `app` target is removed.** quillkit no longer reads `App.yaml`, `app.css` or `icon.svg`/`icon.png`, and `serve app` and `build app` are refused as an unknown target; `check` no longer resolves an app, so it takes no `--drafts`, and `init` writes `quillkit build` as the `build` script. A deployment that used the app stays on quillkit 0.29, or moves to a custom shell on `@quillmark/svelte`'s `createWorkspace` over a quiver `build quiver` lays.

**`skill/` starts a new quill as a draft and ends in studio.** A quill is built at `quills/<name>/0.0.1/`, which `serve` and `check` include and `build` leaves out without `--drafts`, and is promoted to `0.1.0` when the person signs off. Before studio opens, the starter `letter` quill goes unless it was asked for, and `Quiver.yaml` takes the office's name for the forms. The scripts' `pdfjs-dist` installs as `pdfjs-dist@6`, the major they are tested against.

## v0.29.0 - 2026-11-30

**The package carries what an agent needs to build a quill from example documents**, under `skill/`: the commands for each step, a `Quill.yaml` and a `plate.typ` reference, and two scripts. `intake.mjs` reads a PDF's fonts, margins, lines and images with their positions, and `compare.mjs` reports how far a render sits from its source, line by line. Both need `pdfjs-dist`, installed with `npm install --no-save pdfjs-dist`. The `quillmark` Claude Code plugin in this repository drives them.

**Studio's editor comes up before the page.** A quill's form mounts while its session opens, as the app's does, and the page follows once the render build has loaded; what is typed meanwhile is on the first page painted.

## v0.28.0 - 2026-11-29

**Breaking: quillkit runs `@quillmark/wasm` 0.142.0.** A quill's `Quill.yaml` and documents resolve unquoted values by the YAML 1.2 core schema and a `<<` merge key fails to load.

**Studio and the app boot sooner.** The quiver, and the app's document store, open while the core downloads rather than after it.

**`serve` packs each target into its own directory**, `node_modules/.quillkit/<target>`, so `serve studio` and `serve app` on one quiver no longer break each other's repacks with `pack failed: ... ENOENT`.

The app's **Download Word** button follows the document on screen: a quick switch between documents no longer shows the previous quill's button. `serve` and the watcher read a file or directory whose name starts with two dots, such as `..notes`, as inside its root, where they refused it as outside.

## v0.27.0 - 2026-11-24

**The carried `@quillmark/wasm` is 0.141.0.** A `text` or `richtext` field declaring `multiline:` fails to load as `quill::field_parse_error`, where `check` reported it as `quill::deprecated_multiline`, so `check` fails such a quill; declare `shape:` instead. An unquoted document value whose text is not the number YAML reads it as, such as `0012` or `1.50`, stays the text written, so a `text` field prints `0012` (Quillmark's 0.140 → 0.141 migration).

## v0.26.0 - 2026-11-21

**The carried `@quillmark/wasm` is 0.140.0.** A quill declares its cards in one `schema:` block, `main` and each card kind as peers, and one holding a top-level `main:` or `card_kinds:` fails to load as `quill::unknown_section`, so `check` fails it; `ui.layout: flat` and the retired spellings `plaintext`, `string`, `inline` and `ui.multiline` fail as `quill::field_parse_error`. The typed writer refuses a member a group's `properties`, or every world of a variant-bearing enum, leaves undeclared, as `edit::unknown_field` at the member, where it stored a value nothing drew or rendered (Quillmark's 0.138 → 0.139 and 0.139 → 0.140 migrations). `init` lays the letter quill under `schema:`.

**Studio and the app download Word.** A **Download Word** button beside **Download PDF** writes the document as a `.docx` through the engine's `docx` format, offered where the quill on screen lists it, which a Typst quill does and an acroform one does not. The app's waits for the page as its PDF does and refuses a document that does not render.

**`quillkit render <quill>` renders one quill's document to files.** The document is the quill's example where it declares one, else its seed; `--seed` or `--example` names one, and a markdown path after the quill renders that file. It writes one PDF, one `.docx` under `--docx`, or one PNG per page under `--png`, into `--out` or the working directory, through the engine and fonts `check` renders through, and prints the files it wrote.

## v0.25.0 - 2026-11-14

**The carried `@quillmark/wasm` is 0.138.0.** A newline inside a paragraph prints as a line break, so a body wrapped across source lines prints its wraps, and a `text` or `richtext` field declares `shape: line | lines | blocks` where it declared `multiline`, which `check` reports as `quill::deprecated_multiline` (Quillmark's 0.137 → 0.138 migration).

**The app prints.** A **Print** button beside **Download PDF** hands the same PDF to the browser's print dialog, opening it in a tab to print from on a phone and in Safari.

## v0.24.0 - 2026-11-09

**The carried `@quillmark/wasm` is 0.137.0.** A write mints a new block id from a digest of the value it lands on, so a retired id returns only on a write against the value it was minted on, and acroform option boxes stamp as one radio field.

**A save flushed on leaving a document no longer marks it the open one** once a new document or the landing has opened, so a reload lands where the reader went.

## v0.23.0 - 2026-11-06

**The carried `@quillmark/wasm` is 0.135.0.** A document opens through `Document.parse`, and a `text` field rests as plain content, its paragraphs a blank line apart and its lines `\n` apart.

## v0.22.0 - 2026-11-02

**The carried `@quillmark/wasm` is 0.134.1.** Every body and `richtext` value is the content model, blocks, containers, anchors and table cells each carrying an id, and every composable card carries a `$id` (Quillmark's 0.133 → 0.134 migration).

## v0.21.0 - 2026-10-29

**Studio, the app and `check` render over `@quillmark/fonts`.** Each builds its engine over the suite's ten families, from TeXGyreTermes to Inter, so a run a document sets in one of them prints in it on the page, in the gate and in any other client that loads the suite, where it fell back to the surrounding font with `typst::unknown_font_family`. The format popover in both clients offers the ten families, TeXGyreTermes under its label, Termes. quillkit depends on `@quillmark/fonts` at exactly its workspace version, and the bundle's `carried.json` names it beside the svelte surfaces, the quiver and the wasm.

**The carried `@quillmark/wasm` is 0.133.0.** A `<qm-span family="…">` pair inside a line sets its text's font family, and a table writes as a pipe table or as HTML, which spells merged cells and the layout `qm-table` and `qm-cell` spelled before: markdown wrapping a table in either keeps the table and loses its widths, placement, header setting and cell alignment. Rewrite such a table as HTML. Any other `qm-<name>` element but `qm-anchor` imports as what it wraps, warning `qm-<name>`, and a definition list as one paragraph, so `check` fails a quill whose example holds one; a plate calling `qm.elements.update(..)` no longer compiles. A table cell breaks inside an email address or a dotted name, where one wider than its column ran into the next cell. Every PDF carries a title, the quill's `description` where neither the render nor the plate names one.

**A quill's example is what its `Quill.yaml` declares.** The example document `check` gates and studio opens is the seed with every field's `example:` and every kind's `body.example` committed, one card per kind; a root `example.md` is an ordinary file the quill does not read, and `check` warns while one remains, failing on it under `--strict`. Move each value onto its field and delete the file (Quillmark's 0.132 → 0.133 migration). A quill declaring no example opens on its seed. `init` lays the letter quill with its example in `Quill.yaml` and no `example.md`.

**Studio's picker spaces its controls at the bar's inner rhythm**, 8px, where it spent 12.

**The app's footer stands on the header's plate**, where it showed the page tone, so the two bands framing the panes match.

**The app's colours hold in a built deploy.** The bundle's minifier lowered `light-dark()` into variables that resolve to no colour where the preset states its poles, so the app's Download PDF press and an error's red drew nothing in a built app or studio; both clients now build for browsers that carry `light-dark()` natively. The press beside Download PDF stands at its height, studio's head holds its picker and the quiver's sentence on one line where the width allows, and a stalled page's notice starts on the sheet's edge over a pane already in the desk's tone. Studio's failed-open room keeps that tone too, and the documents drawer's Close press carries its name once.

**`check` says what the CLI says.** A failure prints each diagnostic whole beneath its `FAIL` line, with its code, `file:line:col` and hint, and names whether the seed or the example failed to render. A pass prints the warnings it carried, the plate's compile warnings such as a font nothing bundles, the quill's load warnings and the app's, and `--strict` fails on them. `--help`, `-h` and `help` print the usage.

**Studio under `quillkit serve` follows a repack without a reload.** Save a plate or a `Quill.yaml` and the page repaints with the document in hand carried across, as it already did under the workspace's dev server; a reload, which reseeds, is no longer the way to see an edit. `serve` streams the repack at `/.quillkit/events`, and `preview` and a deployed studio stream nothing.

**A deploy's quiver is one `.quill` bundle per quill, its fonts inside.** `build` packs, and studio and the app read, through the `@quillmark/quiver` quillkit carries, which writes format 3: `<name>@<x.y.z>.<digest>.quill` beside `quiver.json`, and no `fonts/`. Rebuild a deploy to move it; a page still open on the previous client refuses the new quiver as newer until it reloads. `serve` and `preview` serve a `.quill` bundle as `application/vnd.quillmark.quill+zip`.

## v0.20.0 - 2026-10-26

**quillkit builds a quiver into a standalone app.** `app` is a target beside `studio` and `quiver`: a form for the people filling a quiver's forms in, beside the page it prints, with a Download PDF press that waits for the page to catch up and refuses a page that does not render. One quill opens its form and several open a card each; a phone shows one pane at a time under a Form/Page switch. My documents keeps every document a reader starts in their browser, keyed by the app's address, to reopen, download as `.md` or delete, and a reload reopens the one that was open. The app opens every quill in the quiver at its latest version, and the rest is found by name beside `Quiver.yaml`: `App.yaml` names the app's `title` and `description` and refuses any other key, `app.css` is linked last and its `url()` files are copied into the deploy, and `icon.svg` or `icon.png` is its icon. `build app` warns on a selector the theming contract does not promise and on a quill declaring no `license`.

**A document reopens on the version it was made on.** A version a later release no longer opens by default stays openable while the quiver holds it, and offers Update to the latest form with the document's markdown offered first.

**The verbs are `init`, `check`, `build`, `serve` and `preview`, each over the quiver in the working directory, and `build` and `serve` take a target, `studio` where none is named.** `test` is `check`. `studio` is `serve`, which repacks on save and always packs drafts, and `preview` serves the build in `dist/`, whichever target it is, with the cache headers a host owes it. `site` is `build`, which lays studio, the app or the quiver alone into `dist/`. `-D`, `-o` and `-p` spell `--drafts`, `--out` and `--port`, and `--open` opens the page in the platform's browser. `--quiver`, `--host` and `--templates` are gone, and a verb refuses a flag it does not take.

**quillkit carries `@quillmark/quiver` and `@quillmark/wasm`.** Both are exact dependencies, the versions both clients are built against, so a quiver installs quillkit alone and the gate renders through the wasm a deploy serves; `init` writes a `package.json` naming quillkit and nothing else. A quiver's own `@quillmark/*` install is not read, and neither is `quillkit.config.js`, so a custom `engine` export no longer reaches the gate.

**Templates are gone.** Studio draws no template picker and reads no `?template=`, `check` and `build` take no `--templates`, and a deploy lays no `templates/`. A quill's filled page is its `example.md`.

**The carried `@quillmark/wasm` is 0.130.0.** Nothing a quill or a markdown document spells changes. A stored `Document` row tagged older than `quillmark/document@0.124.0` fails to load, which studio and the app never meet, since both keep a document as its markdown.

## v0.19.3 - 2026-10-23

**Studio's editor splits a list to number a selection, and pastes a Word list as a list.** The client compiles `@quillmark/svelte` 0.26.0 in: `Mod-Shift-7`/`Mod-Shift-8` and the toolbar buttons on a selection inside a list of the other kind split the selected items out, where they retyped the whole list, and a list copied out of desktop Word or Outlook pastes nested by level, where each item landed as a paragraph.

## v0.19.2 - 2026-10-23

**Studio's editor writes lists as Google Docs and Notion do, and its preview zooms.** The client compiles `@quillmark/svelte` in, so its 0.25.0 is what an author here works in: list items spaced as paragraphs are; Enter, Tab and a typed marker acting on the line a writer means; `Mod-Shift-7`/`Mod-Shift-8` and two toolbar buttons numbering or bulleting a selection; two lists of a kind an edit leaves touching counting as one; text copied from inside a line pasting as text; Alt+↑/↓ moving an item; and several pasted lines joined in a one-line field, or a row each in an array of them. Tab and Shift-Tab stay in a body, and Escape leaves it. The preview draws every page at one zoom.

## v0.19.1 - 2026-10-22

**Studio links to a template.** `?template=army_memo` opens the template whose file is `army_memo.md` in the quill its `$quill` names, and the address bar carries the template opened, by its file less the `.md`, beside the quill, so a link sent from studio opens that starter. Picking a quill, importing a document or turning examples on or off takes the template out of the address bar; an edit leaves it, and a reload reopens the template. A name the manifest does not list opens what `?quill=` asks for and is taken out of the address bar.

## v0.19.0 - 2026-10-21

**The carried `@quillmark/wasm` is 0.129.0, and an acroform quill migrates.** An acroform quill's field spec is `Form.yaml`, and one holding `form.yaml` fails to open as `acroform::legacy_form_yaml`; a field `rect` with no width or height, or wholly off its page, fails as `acroform::invalid_field_rect`, and an `option:` naming no value of its enum as `acroform::invalid_option`. A quill whose `requires` floor is above the running release fails to load as `quill::requires_unmet`, where it failed as `quill::engine_too_old`. A one-line text value prints in a Typst plate with no space at either edge, so the starter letter prints its recipient without the `flush` helper it carried. Markdown spelling a footnote, `$…$` math or a `: ` description renders it, where it printed as text, and `ui.layout: flat` loads with `quill::deprecated_flat` and a loose field declared after a top-level object with `quill::field_after_object`, neither of which `quillkit test` reads. quillmark's migration guides from 0.126 → 0.127 to 0.128 → 0.129 cover each step. Studio's editor opens a field holding a footnote, an equation or a definition list read-only.

**Studio draws a card's top-level `object` as a panel.** Each top-level object joining no `ui.group` is an accordion panel, one open at a time, its `title` the header and its properties standing inside; the card's other ungrouped fields stand above the panels, and each `ui.group`'s panel follows them. An object inside an object stays a subform. `ui.layout: flat` changes nothing studio draws, where it drew the object without a frame of its own.

## v0.18.1 - 2026-10-19

**The carried `@quillmark/wasm` is 0.126.2.** `max:` on a `text` or `richtext` field caps its characters: a longer value warns `validation::over_length` and renders, and a `default:` past the cap fails the load. Studio's editor takes no keystroke past the cap.

## v0.18.0 - 2026-10-17

**The carried `@quillmark/wasm` is 0.126.1, and every quill migrates.** `string` and `plaintext` are `text`, `inline:` and `ui.multiline` are `multiline:`, a PDF-form quill carries `form.yaml`, and a Typst plate computing with a former `string` value reads the string off the content it now receives through `qm.str(..)`; `sections:` fails the load, and `ui.group` loads with `quill::deprecated_groups`, which `quillkit test` does not read. The starter quill spells `text`. A document studio seeds pins `name@MAJOR.MINOR`. quillmark's 0.125 → 0.126 migration guide covers each step. A stored line break in a one-line `text` value renders as a space and warns `validation::line_break_folded`.

**The `engines` floor is Node 22**, where it was Node 24, so npm on Node 22 resolves the newest release rather than preferring one from before the floor rose. (#766)

**Studio shows a lost edit over the paint.** An edit the document did not store (`commit-lost`) and a page the preview would not paint (`paint-failed`) take the strip over the preview, with the error's code and message, until the next edit lands. They reached nothing on screen, so a lost edit went unseen.

**Studio's `?quill=` selector is `x.y` or `x.y.z`.** `?quill=showcase@1` names no quill, so the catalog's first opens and the address bar is corrected to it; `?quill=showcase@1.0` opens the highest `1.0.z`. An imported document whose `$quill` is `showcase@1` lands in the quill on screen.

**`quillkit test --templates <dir>` gates a collection's templates.** After the quills, every template `templates.json` lists opens in the quill its `$quill` names, a selector such as `usaf_memo@0.3` resolving as studio's template door resolves it, and renders. A ref the quiver does not hold fails the template, and so does one resolving to a draft unless `--drafts` is given, since a site laid without `--drafts` does not serve it. Any diagnostic its parse, conform or `quill.validate` raises fails it, a warning included. A template is read with `@quillmark/wasm`, which must resolve from the collection even where `quillkit.config.js` supplies the engine. A manifest naming a file the directory does not hold is refused before anything renders.

**A quill's `example.md` is held to every diagnostic.** `quillkit test` fails a quill whose example raises any diagnostic in its parse, its conform or `quill.validate`, a warning included, as `quillmark validate` fails it, where only an example that would not open or render failed the quill.

**A `templates.json` entry naming its file by an absolute path is refused** by `test`, `studio` and `site`, where one inside the directory passed and the client could not fetch it.

**A flag that takes a value fails the verb when given none**: `--templates`, `--out` or `--quiver` last on the line, empty after `=`, or followed by another flag, where the verb ran as if the flag were absent or took the next flag as its value.

**`quillkit init [dir]` lays a new quiver.** It writes `Quiver.yaml`, one quill under `quills/letter/0.1.0/` that passes `quillkit test` and opens in `quillkit studio`, and a `package.json` pinning `quillkit`, `@quillmark/quiver` and `@quillmark/wasm` at the versions this release carries. A directory already holding a `Quiver.yaml` or `quills/` is refused.

## v0.17.0 - 2026-10-12

**The carried `@quillmark/wasm` is 0.125.0, and every Typst plate migrates.** A plate imports the helper as a module, `#import "@local/quillmark-helper:0.2.0" as qm`, and reads its members through it: `qm.data`, `qm.ink(dict, "field")` where it wrote `ink(dict).field` or `display(..)`, `qm.region` where it wrote `field-region`. Any other import fails the render as `typst::helper_import`. A value the plate prints itself surfaces no region in studio's preview, so a field stays click-to-edit printed through `qm.ink` or claimed with `qm.region`. A card spelling `ui.group` warns `quill::deprecated_groups`; `sections:` replaces it. quillmark's 0.124 → 0.125 migration guide covers each step.

## v0.16.1 - 2026-10-10

**The carried `@quillmark/svelte` pins `prosemirror-view` 1.42.6, which closes the paste-handling XSS of GHSA-c8x8-7fp4-3x9w.**

## v0.16.0 - 2026-10-10

**The carried `@quillmark/wasm` is 0.124.0.** An inline `<br>` in a document body or a table cell renders as a line break, where it rendered nothing, and a `richtext(inline)` value holding one fails validation as `validation::not_inline`; a quill whose such field's `default:` holds one fails its load the same way. A `qm-table` wrapper lays out its table by `widths`, `align` and `headless`, a `qm-cell` pair aligns its cell, `- [ ]` and `- [x]` render a box, and a `qm-<name>` element renders through the renderer its plate registers in the helper's `elements` state, warning `typst::unregistered_element` where it registers none. A plate styling `table.cell.where(y: 0)` styles a headless table's first row too.

## v0.15.0 - 2026-10-06

**The carried `@quillmark/wasm` is 0.123.0.** An acroform quill whose `form.pdf` holds a widget in a page's `/Annots` fails to open as `pdf::existing_acroform`, whatever its catalog `/AcroForm` holds, and one whose trailer, catalog or page-tree node names a key twice or with no value as `pdf::parse`. A Typst `plate_file: ./plate.typ` names the file at the quill root, where it failed as `typst::plate_missing`. An open matrix's added item with a blank `title` fails validation as `validation::enum_violation`, in a `default:` as `quill::default_not_in_enum`.

## v0.14.0 - 2026-10-05

**The carried `@quillmark/wasm` is 0.122.0, and only `true` and `false` are booleans.** An unquoted `y`, `n`, `yes`, `no`, `on` or `off`, in any case, is the text written: a `string` field prints it where it printed `false` or `true`, and a `boolean`, `number` or `integer` field fails validation as `validation::type_mismatch` and the render as `validation::coercion_failed`. A word where `Quill.yaml` takes a boolean fails the load. A Typst `plate_file` holding a `\` fails to open as `typst::plate_path_invalid`, a tag warns as `parse::unsupported_yaml_tag` on every node that carries one, and a failed Typst render lists the quill's load warnings after its errors, which studio prints at their own severity.

## v0.13.0 - 2026-09-30

**The carried `@quillmark/wasm` is 0.121.0, and a quill whose plate reads a matrix's `held` fails the render.** A matrix reaches the plate as the members it holds, so a plate reading `m.held` or `m.title` fails to compile; the helper's `roster(data, "<field>")` prints the vocabulary. A `seed:` or `default:` storing a member's `held` fails the load, and an acroform quill declaring an open matrix fails it as `quill::open_matrix_unsupported`. An example storing a member's `held` fails `quillkit test` as `validation::held_stored`, and a member mapping naming no `held` reads ticked. Studio ticks a member by writing it and unticks by removing it, and an `open: true` matrix takes added items through an add box that searches the document's checklists first. An `object` may declare `ui.layout: flat`, and studio draws it without a frame of its own; an object alone in its group is named by the section header. A `ui.layout: table` column that is not a leaf fails the load as `quill::table_column_not_leaf`, where it was `quill::table_column_not_flat`.

## v0.12.0 - 2026-09-30

**The carried `@quillmark/wasm` is 0.118.0, and a quill that loaded may not.** A card kind may declare `seed:`, what Add writes into a new card of it, and the seed studio opens on carries each kind's in its card. A `seed:` failing its field's checks, or rendering as the unanswered field does, fails the load (`quill::seed_*`). A document's `$seed` warns wherever the card it seeds would, so `quillkit test` can fail a quill whose example carries one.

## v0.11.0 - 2026-09-29

**Studio offers a collection's templates.** `quillkit studio --templates <dir>` and `quillkit site --templates <dir>` serve a directory of starter documents and the `templates.json` listing them (`{ name, file, description? }`, other keys ignored) beside the quiver, and the head draws a **Templates…** select over them. A pick opens the document in the quill it names. A manifest naming a file the directory does not hold is refused before anything is served or cleared.

**A document naming its quill by selector opens in it.** An import whose `$quill` is `usaf_memo@0.3` lands in `usaf_memo@0.3.0`, resolved as a `?quill=` link is, where it landed in the quill on screen.

**Studio opens on a quill's example document.** **Examples** in the head is a toggle, on until turned off, and the browser remembers which. On, a quill opens on its root `example.md` (`quill.exampleDocument()`) in the blank seed's stead; off, on the seed. A quill shipping none opens on its seed either way, and an example that will not open is said in the notes and the seed stands in. Toggling reopens the quill, discarding what the document holds. A repack or an import lands as it stands.

**The carried `@quillmark/wasm` is 0.117.0, and a quill that loaded may not.** `example:` on a field at any depth fails the load (`quill::field_parse_error`), and `body.example` fails it too (`quill::invalid_body`): a format hint moves into `description:`, and a filled page is the quill's root `example.md`. `version: ""`, a tagged version such as `!!float 1.10`, and a card kind named `main` fail to load. **`quillkit test` renders a quill's example** beside its seed, where it ships one, and fails the quill on an example that will not parse or whose `$quill` is not the quill's bare name (`quill::example_reference`). A quill shipping no fonts renders in Roboto, where it rendered in Figtree.

## v0.10.0 - 2026-09-27

**Studio fills a quill's examples on a press.** **Fill examples** in the head writes each unanswered top-level field's `example:` as its answer, on the main card and every composable card, so a page is judged with answers in it without typing them. A field already answered keeps its value, and an example nested under an array's `items` or an object's `properties` is not written. A document still opens as the seed.

## v0.9.0 - 2026-09-26

**The carried `@quillmark/wasm` is 0.116.0, and a quill that loaded may not.** `ui.title` on a field, on `main` or on a card kind fails the load: the label is a top-level `title` beside `description`. A `{field}` token in a `title` fails as `quill::title_template`, and a `title` on an array's `items` as `quill::title_on_items`. `body.unsupported` fails as `quill::invalid_body`. An unquoted `version: 1.10` loads as `1.10` where it loaded as `1.1`. **A seed answers nothing**: `quillkit test` renders, and studio opens on, a document with every field absent and every body empty, where both filled each field from its `example:` and each body from `body.example`. A plate that rendered the examples and fails on the blank fails the gate. A `typst:` key other than `plate_file`, `typst.packages` among them, warns `typst::unknown_key`, and a plate at a subdirectory `plate_file` resolves a bare path from its own directory.

**`site` and `studio` refuse a pack with no `quiver.json`.** The client reads the quiver through the copy of `@quillmark/quiver` it was built with and packs through the collection's, so a collection pinned behind the client packs a tree the client fetches nothing of; the verb names the upgrade instead. The host rule naming `quiver/latest.json` names `quiver/quiver.json`, and https is owed because nothing checks the artifact's bytes against their names.

## v0.8.0 - 2026-09-23

**`quillkit site --drafts` packs the draft space.** Versions below `0.1.0` reach the laid-out quiver, so a deployed studio previews a collection's prototypes as `quillkit studio` does locally. Without the flag `site` takes quiver's floor as before.

## v0.7.0 - 2026-09-23

**The carried `@quillmark/wasm` is 0.115.0, and a quill may declare three shapes it could not.** `type: matrix` with a `members:` roster, one flat `{id: Title}` mapping, `ui.layout: "table"` on an `array<object>`, and `max:` on an array all load and reach `schema()`; `quillkit test` passes what it passed, every addition being a key a quill may declare rather than one it must. Every column of a `ui.layout: table` array is a leaf, a container column failing the load (`quill::table_column_not_flat`). A matrix member stored as a mapping is ticked only where it names `held: true`: `{ detail: X }` is unheld with its detail retained, and nothing reports it. Two more are worth knowing before an author writes one. A `max:` never gates render — an overflowing document warns `validation::cardinality` at the field's own path and renders — while a `default:` or `example:` longer than the cap fails the load (`quill::{default,example}_over_max`). And a card kind declaring `body.enabled: false` warns (`quill::bodiless_card_kind`): a repeated record someone fills in is a row, an `array<object>` on the card that owns it, and the warning says so at load rather than at review. It is a warning and not a refusal because a bodiless positional kind — a page break, a rule, an inserted signature block — is a card, and nothing in `Quill.yaml` tells the loader which it is looking at.

**The studio fills what the carried release loads.** The client compiles `@quillmark/svelte` in, so what that package releases is what an author here works in: a `matrix` draws its roster as ticks with columns under a held member, a `ui.layout: table` array a grid, a `max:` a disabled add chip beside its count, and a container nested at any depth its own control at the next rung, where the studio drew a line pointing at the source view. A preview click at a nested address opens each row on the way to the cell it names.

**0.6.0's notes misname both siblings its client carries, and 0.2.2's the quiver.** `carried.json` reads each sibling's manifest at the commit a release builds from, and a sibling whose own release has not merged yet states its previous version over source that is already the next one's. 0.6.0 compiles in `@quillmark/svelte` 0.11.0 and `@quillmark/quiver` 0.28.0 under 0.10.1 and 0.27.0; 0.2.2 compiles in `@quillmark/quiver` 0.22.0 under 0.21.0. The 0.2.2 section is corrected here. Those tarballs' `carried.json`, and the `__CARRIED__` their clients report, keep the numbers they were built with.

## v0.6.0 - 2026-09-16

**The carried `@quillmark/wasm` is 0.113.0, and a quill loads under a stricter reader.** Five shapes `quillkit test` passed now fail the load, each naming itself: a `main:` that is not a mapping or carries an unknown key (`quill::invalid_card_schema`), a `ui.group` on a card with no `ui.groups` registry (`quill::implicit_group`, promoted from a warning a binding host never saw), more than 1000 declared fields on one card (`quill::too_many_fields`), a retired `Quill.yaml` key — `must_fill`, `enum`, `ui.order`, `richtext(inline)`, `markdown` — under serde's unknown-key text in place of its own sentence, and a vendored `packages/<dir>/` with no `typst.toml`, which is skipped with a `typst::package_manifest` warning where it used to load under a synthesized `@local/<dir>:0.1.0`. Write the two-line manifest the fallback stood in for.

**The studio hands the document back as a file.** **Download PDF** in the head writes `name@x.y.z.pdf` from the compile the preview is painting, so what is on screen is what is in the file — including a stale paint, which the strip over the preview already names. It is drawn where the quill's backend emits a PDF, that being the one format a document leaves as one file in; `svg` and `png` emit a page apiece. A quill whose PDF spine refuses what its canvas paints says so in that same strip, the emit being a lane the preview does not run. Beside it, **Edit source**'s own download says `.md`, the two doors now naming what they write.

**A plate's `form-field` keeps `text` and `signature`.** A checkbox or a dropdown widget fails the helper's type assert, and `options:` is not a parameter: an interactive non-text widget is the form backend's, so such a form moves to an `acroform` quill or the plate draws the box itself. The backend `pdfform` is `acroform` at every layer — the `backend:` key, the `pdfform::*` diagnostic namespace, the cargo feature — with no alias, so an unmigrated quill fails at render with `engine::backend_not_found` and a half-migrated one at load with `quill::unknown_section`.

**A document is fenced `~~~` and nothing else.** A `---` at document start opens no root block: it is a thematic break and a setext underline again, so a document fenced that way fails `parse::missing_quill`, whose message names the edit when the block declares `$quill`. Every column-zero `~~~` block is a card whatever its info string, `~~~rust` included, so a backtick fence is the whole escape hatch. A `.quillignore` is not read: a bundle carrying one ships it as an ordinary file, and whatever it excluded ships too.

**An image in a content field draws nothing and warns.** What a content image's `url` names is undecided, so the Typst backend lowers the island to nothing and mints one `backend::declined_construct` warning per content field — a sixth warning family, and the first a backend observes rather than a quill declares. The example render still passes: `quillkit test` asks for artifacts and reads no warnings, so this reaches an author through `RenderResult.warnings` at a surface that prints them. Storage is untouched: the island still parses, stores and round-trips.

**Every member of the content vocabulary spells its payload in `attrs`, and the vocabularies are closed.** A quill under test is unaffected by either: both are wire shapes, `quillkit test` reads diagnostics rather than content, and a quill's own markdown and Typst are untouched. What moves is a golden held over rendered bytes — coincident marks reorder on the tie-break and the generated Typst nests their wraps the other way for identical glyphs — so a content hash or a Typst golden recomputes once.

**The previous carried step, 0.111.0, made the PDF spine check what it was trusting.** `quillkit test` refuses two shapes it passed: a pdfform base carrying its own `/AcroForm` (`pdf::existing_acroform`), which shipped a double-form PDF whose behavior was the reader's choice, and a non-finite widget rect (`pdf::bad_rect`), which wrote an unparseable PDF. Both are the quill's to fix — strip the background, correct the `form.json` geometry — and both are PDF output only, SVG and PNG drawing values regardless.

**A `quillkit.config.js` that throws fails the gate, and an artifact that will not load says what broke.** A config carrying a syntax error, a specifier that does not resolve or a throwing statement names the file and the error under it, where it read as a config that was not there and the gate rendered every quill through `@quillmark/wasm` and printed a pass table for it. Absence is the only fall-through and it is the filesystem's answer, not an error's. The artifact splits the same way: one that will not resolve names its install, and one that will not import or will not instantiate carries what threw.

**`--quiver=<dir>` is read.** A verb took the flag as `--quiver <dir>` alone, so the `=` form matched nothing and every verb fell back to the working directory — `quillkit test`, the documented gate, graded the wrong tree and exited 0 on it. Both spellings are read now.

**Studio's address bar names the quill on screen.** `?quill=showcase@1.0.0`, the grammar `getQuill` already takes, so a selector (`?quill=showcase`, `?quill=showcase@1`) resolves through the quiver. A boot opens what the URL asks for where the quiver holds it and the catalog's first quill otherwise, and a pick, a document that names its own quill, or a repack writes the ref back. A query rather than a path segment: a deploy is static files behind whatever host the author has, and a query participates in no file resolution and drops out of the relative base the client reads its quiver off. A reload keeps the quill and still reseeds the document.

**A collection installed under `node_modules/` repacks on an edit.** The watcher read `node_modules` and `.git` segments of the absolute path rather than of the path below the watch root, so a quiver at `node_modules/@scope/quills` — the way canon points studio at an installed collection — had every file under it read as the pack's own write, and studio silently never repacked.

**Studio's source panel keeps a draft through a drag that ends outside it.** A click's target is the nearest common ancestor of press and release, so dragging a text selection past the panel edge released at the dialog and discarded the edited draft with no confirmation. The close checks where the gesture began too.

**The studio server closes what a cancelled request opened.** A read stream piped into a response had no teardown of its own, so a client cancelling mid-body left the fd open for the life of the process; one erroring on a file a repack removed under it took the server down mid-session. `quillkit <not-a-verb>` prints usage for every spelling, `toString` included.

**The README states what a host owes a deploy, and every recipe gates before it packs.** Four rules: `assets/*` immutable, no edge cache on `quiver/latest.json`, a missing path answered as a 404, and https. The last two are the ones a default gets wrong — an SPA fallback turns a missing file into the client's own HTML under a 200, which reaches the loader as a digest mismatch, and a page off a secure context has no `crypto.subtle`, so arriving bytes go unchecked. `site` stats each `Quill.yaml` as a sentinel and parses none, so `quillkit test` stands ahead of it in the recipes rather than inside the verb.

## v0.5.4 - 2026-08-26

**The carried `@quillmark/wasm` is 0.110.0, and the gate refuses only what the render floor refuses.** A quill whose document holds a value the floor adopts — a bare scalar where an `array` is declared, `"3"` for an `integer` — passes where it was fatally `validation::type_mismatch` while rendering correctly, so a fatal validation diagnostic under test means the document does not render. A bare scalar stringified into an `enum` field is domain-checked on that string, so a spelling outside `values:` is caught where it was silent.

## v0.5.3 - 2026-08-24

**The carried `@quillmark/wasm` is 0.109.0, and a quill under test keeps two adjacent containers apart.** Two quotes in a row typeset as two, two ordered lists number from their own firsts rather than the second running on from the first, and the CommonMark idiom for spelling two lists apart keeps the second list's marker. A container inside a list item no longer ends that list either, so an item's quote or fence stays the item's and the items below it keep their numbering.

## v0.5.2 - 2026-08-21

**The carried `@quillmark/wasm` is 0.108.3, and a quill under test renders a paragraph that is one bare Typst marker.** A body holding the `/` that opens the slash menu compiles, where the studio's preview answered `expected colon` on that keystroke; the same escape covers `-`, `+`, `=` and `N.`, a marker at the head of bold text or a table cell, and text after inline code or an image opening with `(` or `.name`.

## v0.5.1 - 2026-08-19

**The carried `@quillmark/wasm` is 0.108.1, and a quill under test can be filled at depth.** A content cell under `variants:` reads at its codec, so the studio's editor mounts a leaf over one where it stood a line pointing at the source view; the same holds for a content property of an `object`. A quill whose classification world is four `plaintext` cells is fillable from the visual surface.

## v0.5.0 - 2026-08-19

**The studio carries the editor's nesting ladder, its pressed-header hold and the preview's bounded fold.** The client compiles `@quillmark/svelte` in, so what that package releases is what an author here works in: depth stated by verticals rather than rules across a block, a pressed section header held in the fold as the one above it collapses, a discrete hop that outranks the follow, and a caret into a table cell that takes the scroller with it. The shell taking the viewport's width rather than its widest mount is the studio's own — it is the surface that spends the whole screen on two mounts, and a host holding its content to a maximum never saw it.

## v0.4.0 - 2026-08-18

**The carried `@quillmark/wasm` is 0.108.0.** A quill under test gains depth and two shapes. Every type nests at every position the schema admits, so a property or an element declares whatever a card-level field declares, itself included; an enum may declare `variants:`, per-member fields that exist only in the world its discriminant selects — which the editor draws, so an author sees the cells appear and retire as they pick — and a plate may claim the ink it composes for a field with `field-region`, which puts a computed block in the region table the preview reads.

**A plate under test loses `plaintext(field)` and the date wrapper.** The helper exports no content-to-string coercion, and a present date is a native `datetime` whose ink is reached by schema address: `display("issued", "[year]")` where `(data.issued.display)("[year]")` stood. Both old spellings are compile errors rather than silent degrades, so a plate carrying one stops rendering in the studio until it moves. Five schema declarations fail load: a nested `richtext(inline)` literal over more than one paragraph, a container-shaped literal on a variant-bearing enum, two variants declaring one name differently, a `default:` or `example:` on a typed dictionary, and `must_fill:` anywhere at all — the last two naming the migration in the diagnostic, since obligation is now a reading of `default:` rather than a key beside it.

**A quill under test carries its defaults per cell.** An absent container descends into its properties, so a cell's `default:` reaches the plate whether or not anything above it is authored — a shape a studio note used to report as unanswered while the render printed the value. The studio's `must_fill` notes are unchanged in code and narrower in fact: they name the cells that declare no `default:`, and a typed dictionary is not one of them.

**A release's notes name what its tarball carries, read off the tarball.** The line was minted from the release branch while the client is built from the merge commit, so a sibling release landing between the two made them disagree: 0.2.1's notes name a `@quillmark/svelte` its client does not carry, corrected here. `dist/client/carried.json` is the one mint, the notes render it, and the promoted changelog section carries no copy.

**`studio` packs drafts; `build` and `site` no longer do.** Quiver's floor leaves quills under `0.1.0` out of a built artifact, and the two verbs that write deployments take it. `studio` is the author's own viewer, so it asks for the whole tree and a quill mid-draft stays on screen.

## v0.3.0 - 2026-08-14

Carries `@quillmark/svelte` 0.5.0, `@quillmark/quiver` 0.23.0, `@quillmark/wasm` 0.105.0.

The carried `@quillmark/wasm` is 0.105.0. A quill under test declaring `""` among an enum's `values:` now fails to load, the blank being the engine's to supply; and the studio's notes gain a `must_fill` warning per obliged cell the document leaves unauthored, which is the studio reporting the completeness signal a consumer's editor will show.

The studio's paint stops following the caret when the focus lands on a leaf that reports none: a click into any form control left it following the leaf the focus left, and each keystroke typed into the control scrolled the paint back there. The bridge wires `onActiveLeafChange={preview.endFollow}` beside the caret hop it already had.

## v0.2.2 - 2026-08-13

Carries `@quillmark/svelte` 0.4.0, `@quillmark/quiver` 0.22.0, `@quillmark/wasm` 0.104.0.

The carried `@quillmark/wasm` is 0.104.0. The studio and `test` name no field address and read no schema domain, so the release's breaks reach neither; a quill under test that authors the retired `enum:` modifier now fails to parse, which is the studio reporting what the engine will.

## v0.2.1 - 2026-08-11

Carries `@quillmark/svelte` 0.3.1, `@quillmark/quiver` 0.21.0, `@quillmark/wasm` 0.103.0.

## v0.2.0 - 2026-08-11

Carries `@quillmark/svelte` 0.3.0, `@quillmark/quiver` 0.21.0, `@quillmark/wasm` 0.103.0.

The carried `@quillmark/wasm` is 0.103.0, where `init()` is the only door to `Quill` and `Document`. The studio and `test` await that gate and reach no class through it, so the resolution rules are unmoved.

**The bundle names what it carries.** The client compiles in `@quillmark/svelte`, `@quillmark/quiver` and `@quillmark/wasm`, and nothing in a consumer's tree records which copies: a browser resolves nothing, so there is no dependency edge to read. `dist/client/carried.json` names all three beside the bundle, the running client holds the same three in `__CARRIED__`, and each release's notes state them in one line. Each is the version its manifest states.

## v0.1.1 - 2026-08-08

The studio client carries the scale it draws with. The `@quillmark/svelte` it bundles declared itself prunable, so `vite build` dropped `core/theme.css` and the codec's three stylesheets out of the client: `studio` and `site` both served an editor whose controls had no border, no background, no padding and no tap floor, under chrome that read as intact. The tool ships its own client, so the fix arrives with this version rather than with a consumer's install.

## v0.1.0 - 2026-08-08

First published version. One bin over the whole author loop: `quillkit test` gates a quiver, `quillkit build` packs it, `quillkit studio` serves the surface over a repack loop, and `quillkit site` lays a deploy out. It replaces the `quillmark-quiver` and `quillmark-studio` bins, and `quiver.config.js` is `quillkit.config.js`.

It ships no runtime dependencies. The loader that packs and the engine that renders are resolved out of the collection's own `node_modules`, so a collection pins the format its quiver is written in and one copy packs however the pack is reached. The studio client is carried rather than resolved, at `dist/client`, so `studio` and `site` need nothing installed to serve it and take no flag naming another. It replaces `@quillmark/studio`, which is not published.

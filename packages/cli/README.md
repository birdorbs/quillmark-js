# quillmark

`quillmark` runs the Quillmark App over your forms: a web page where people pick a form, fill it in, watch the page and download it as PDF or Word, and a REST API that validates and renders the same forms for code. It also makes the forms it serves: start one or adopt a Typst project, gate it in CI, and watch it redraw as you edit.

Each form is a quill, a document format: the fields a document fills in and the plate that prints them, a Typst file that typesets new pages or an existing PDF form whose fields an `acroform` quill fills. A quill is a directory holding `Quill.yaml`, and a `.quill` is that directory packed into one file. Several quills, or several versions of one, sit in a `quills/` folder at `quills/<name>/<x.y.z>/`, and that folder packed is a quiver: `quiver.json` and one `.quill` per quill. [Creating Quills](https://quillmark.dev/quills/creating-quills/) walks through a quill one file at a time, and the [Glossary](https://quillmark.dev/getting-started/glossary/) defines the rest of the terms.

Quillmark's [stability statement](https://github.com/birdorbs/quillmark#status) says what any release can change and what every release keeps.

## Quick start

```sh
npx quillmark@latest init my-letter
cd my-letter
npx quillmark serve --open
```

`init` lays a quill and `serve` runs the Quillmark App over it at `http://localhost:4175/`. Nothing is installed, since `npx` runs every verb. From there:

- **Put it in front of people.** [Running the app](#running-the-app) deploys `serve` on any host that runs Node; [Shipping a static site](#shipping-a-static-site) covers a host that only serves files.
- **Shape the form.** Edit `Quill.yaml` and `plate.typ` with [`serve --watch`](#looking-at-it) open, and gate them with [`check`](#gating).
- **Hand it to Claude Code.** [The plugin](#building-a-quill-with-claude-code) builds a quill from example documents or a Typst template.

A Typst project you already have becomes a quill where it stands, run in its directory; [Adopting a Typst project](#adopting-a-typst-project) says what `adopt` lays:

```sh
npx quillmark adopt main.typ
npx quillmark serve --open
```

## Running the app

`serve` runs the Quillmark App over the quills from one process: the web page and a REST API that validates and renders for code. It needs no build and no config.

**What people get.** The page lists the quills served. A person picks one, fills in the form beside a live preview, and downloads the page as PDF, or as Word for a Typst quill, rendered in their browser. A document they edit is kept in the browser's **Documents** drawer, one tab editing it at a time; **Save as file** writes it to a `.quillmark.json` that the drawer's **Open file…** or a drop on the page opens again, since a browser may clear what it stores; **Copy link** makes a link carrying the whole document, for someone else to open and finish. The page opens each quill on its example document and shows none of the author's controls; `web.author_controls: true` shows them, and so does `--watch`.

**Run it.** From the quill or the `quills/` folder you are in, or naming one:

```sh
npx quillmark check && npx quillmark serve --open    # http://localhost:4175/
npx quillmark serve public/quills                    # a directory pack wrote, as it is
```

**Configure it.** `app.yaml` beside `quills/` names the app, picks what is served, and sets where it listens and the limits on what it is asked; `app.css` beside it sets the page's colours and type. Both are optional, and `check` holds them to what `serve` refuses, so one gate covers a deploy.

**Deploy it.** Any host that runs Node 22 or later and gives it a `PORT` runs `npx quillmark serve --host 0.0.0.0`, with the names it is reached by under `allow_hosts`. There is no authentication: put it behind a proxy or a private network that decides who reaches it. A host that serves files and runs nothing takes `build`'s [static site](#shipping-a-static-site) instead: the same page, without the API.

**What it loads.** It packs the quills once, drafts left out unless `--drafts` or `drafts: true` says otherwise, each one it leaves out named in a warning, and loads every one before it listens: a quill that does not load stops it, and a new quill or version is served after a restart.

**What it answers.** It binds `127.0.0.1:4175`, this machine alone; on any other address it prints that there is no authentication, and it answers only the names `allow_hosts` lists. It compresses the page's assets, brotli or gzip, so a first visit is about 12 MB rather than 40. Every answer carries `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin`; a header that depends on where the app is embedded or proxied, a `Content-Security-Policy` or `Strict-Transport-Security`, is the proxy's to set. It logs one line per API request, its time, the address it came from, method, path, status and duration, and one for each refusal by name or origin, and never a body.

**Size the machine for the renders.** Every validate and render runs in a child process, `limits.workers` of them, each about 170 MB at rest, and one render can grow its process's engine memory to 4 GiB, the most a WASM instance holds. Give the container roughly 1.5 GiB per worker plus the main process, and set `limits.workers` to what it has: a process past 1.5 GiB after a job is replaced, and so is one that traps or passes the render timeout, so a document that exhausts the engine costs that process and not the server. There is no rate limit: the workers and the queue bound what the server spends at once, a full queue answers `503`, and how often one caller may ask is the proxy's to decide.

`--watch` is the same server and the same page with the author's preset: drafts, a repack on every save, the controls shown, and a quill that does not load shown rather than fatal ([Looking at it](#looking-at-it)).

### The API

`/api` is the same quills for code, and `GET /api/openapi.json` describes it, each quill's document schema included as a component named by the quill, so a client generated from it has a type per quill. A document is Markdown, which names its own quill, or the authoring JSON `get_quill`'s `schema` describes, with `quill` beside it. Diagnostics are the engine's, each with its `path` in the document.

| Route                   | Does                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/quills`       | every quill served, its versions newest first, its title, its description and its formats                                                                                 |
| `GET /api/quills/{ref}` | one quill: the JSON Schema of its document, its blank form and its example, as Markdown and as JSON                                                                       |
| `POST /api/validate`    | `{ document, quill?, strict? }` held to the quill: `ok`, the diagnostics and the document back, canonical; a document that fails is still a `200`                         |
| `POST /api/render`      | `{ document?, quill?, format?, today?, ppi?, title?, pages?, blank?, strict?, attachments? }`: the file's bytes, or every page as base64 under `Accept: application/json` |
| `POST /api/link`        | `{ document, quill?, name? }`: a `url` that opens the document in the web page, for a person to review, finish and download, with its diagnostics                         |
| `GET /healthz`          | whether the render workers are ready                                                                                                                                      |

```sh
curl -X POST localhost:4175/api/render -H 'content-type: application/json' \
  -d '{"document": "~~~\n$quill: letter\ntitle: Hello\n~~~\n"}' -o letter.pdf
```

A Markdown document can be the body itself, as `text/markdown`, with the rest of the request in the query; `pages` there is comma-separated:

```sh
curl -X POST 'localhost:4175/api/render?format=png&pages=0' -H 'content-type: text/markdown' \
  --data-binary @letter.md -o letter.png
```

A link carries the document whole in its `#doc=` fragment, which never reaches the server, so the server keeps nothing and the link works as long as the document's quill version is served. `url` is the address the request reached, or the one a proxy names in `X-Forwarded-Host` and `X-Forwarded-Proto`; `fragment` alone goes after the app's root where callers reach it elsewhere. A document with errors still makes a link, since the person opening it is the one who finishes it. With `web.enabled: false` there is no page to open, and the route is a `404`.

```sh
curl -X POST localhost:4175/api/link -H 'content-type: application/json' \
  -d '{"quill": "letter", "name": "Offer for J. Doe", "document": {"fields": {"title": "Offer"}}}'
```

A misspelled field is a warning, not an error, so a render that carries one still succeeds with the field left out. `strict: true` refuses any warning, a `422` with `serve::strict_refused` from render and `ok: false` from validate, as `quillmark check --strict` does. The diagnostics are the document's and the render's; the quill's own, which only its author can fix, are `check`'s to print.

`pages` picks PNG or SVG pages, from 0, each once. A render answered as one file carries `X-Quillmark-Warnings`, how many warnings the JSON answer would list; a page at a listed origin can read it and `Content-Disposition`. Every `GET` answers `HEAD`. Attachments ride as base64 under their keys, or as multipart with the JSON in a `request` part and one file part per key, and those the document does not name are dropped before the render.

A failure is `{ ok: false, error: { code, message, hint }, diagnostics }` with a `serve::` code:

| Status | When                                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------- |
| `400`  | the request does not fit; `pages` with PDF or Word, empty, repeated or past the last page is `serve::pages_invalid` |
| `403`  | a call from a browser page at an origin that is neither the app's own nor listed under `api.cors_origins`           |
| `404`  | a quill not served                                                                                                  |
| `405`  | a method the route does not take, with `Allow`                                                                      |
| `413`  | past a limit                                                                                                        |
| `422`  | a document that does not parse or render, or draws a warning under `strict`                                         |
| `503`  | the queue is full, with `Retry-After`                                                                               |
| `504`  | past the render timeout                                                                                             |

### app.yaml

The person running the app configures it in `app.yaml` beside `quills/`, or names one with `--config`. Every key is optional, and an unknown key is refused. A lone quill serves with none: to configure one, keep `app.yaml` outside it and name it with `--config`, or move the quill under `quills/`, since a file in a quill's directory is packed with it.

```yaml
name: Office forms
description: The forms the office fills in.
quills: . # the directory holding quills/, a quill, a .quill or a directory pack wrote
drafts: false
listen: { host: 127.0.0.1, port: 4175 }
allow_hosts: [forms.example.org] # names answered beside localhost
web:
  enabled: true
  theme: app.css
  author_controls: false
  links: { GitHub: https://github.com/you/forms } # labels and https:// addresses, past the verbs
api: { enabled: true, cors_origins: [https://intranet.example.org] }
limits:
  workers: 3 # render processes, 1 or more; default the CPU count less one, at most 4
  queue: 48 # requests waiting beyond them; default 16 a worker
  render_timeout_ms: 30000
  document_bytes: 1048576
  attachment_bytes: 10485760
  request_bytes: 26214400
  max_ppi: 300
```

`--port` beats the `PORT` variable a hosting platform sets, which beats `listen.port`. `serve` reads every key, `build` reads `name`, `description`, `quills`, `drafts` and the `web` keys and ignores the rest; `check` holds `app.yaml` and its theme in the working directory to what `serve` and `build` would refuse, and `init`, `adopt`, `render` and `pack` read neither file.

### app.css

`app.css` beside `app.yaml`, or the file `web.theme` names, themes the page through the dials [`@quillmark/svelte`'s theming page](../svelte/THEMING.md) documents and nothing else: rules on `:root`, optionally inside `@media`, setting `--qm-bg`, `--qm-fg`, `--qm-accent`, `--qm-danger`, `--qm-review`, `--qm-font`, `--qm-font-mono`, `--qm-font-size`, `--qm-radius`, `--qm-space`, `--qm-tail` and `color-scheme`. Any other selector or property, an `@import`, an `@font-face` or a `url()` is refused with its line, so fonts are the system's.

```css
:root {
	--qm-accent: #0b7285;
	color-scheme: light dark;
}
```

## Starting a quill

`init` lays a quill in the directory, `Quill.yaml` and `plate.typ`, named after the directory in `snake_case` (`my_letter`), and nothing beside them: a one-page letter of three fields and a body, whose comments say what the plate, the blank form and the example are. A directory named for a version, as in `init quills/memo/0.0.1`, lays the quill `memo@0.0.1` in a `quills/` folder, and a `<name>` that is not already snake_case is refused. The quill passes `quillmark check` and opens under `quillmark serve --watch` as laid, declaring `CC0-1.0` as its `license` until you name your own; edit from there. A directory already holding either file is refused rather than merged into.

## Adopting a Typst project

`adopt` makes a quill of Typst you already have, kept as written. Name a project's main file, or a template on [Typst Universe](https://typst.app/universe/), whose own example project is laid:

```sh
npx quillmark adopt main.typ                  # where the project stands
npx quillmark adopt @preview/basic-resume     # into basic_resume/
npx quillmark adopt ../thesis/main.typ -o quills/thesis/0.0.1
npx quillmark render basic_resume --blank -o resume.docx
```

The quill has no fields: its plate is the project's main file, and its one document is the page the project prints, as a PDF or a Word file. `adopt` fetches each `@preview` package the project imports, and each of theirs, from Typst Universe into `packages/`, and copies the fonts the Typst CLI carries into `assets/fonts/` where the project sets text in them, with their licence texts. Libertinus Serif, Typst's default, is the `@quillmark/fonts` suite's Latin subset, so a character outside Latin falls back to another face and no semibold is carried. It reads no installed font: a family nothing supplies is reported, and its files are yours to put in `assets/fonts/`. It prints each package's licence and warns where one names none; following them is yours.

Everything in the project's directory becomes the quill but what a pack leaves out, so a file too large for a quill is refused by name: move it out of the folder and adopt again. Once adopted, `quill.exclude` in `Quill.yaml` lists what else the directory holds that is not the quill.

Run `adopt` again, with no file, after the plate imports another package or sets text in another Typst face: it reads the plate from `Quill.yaml`, vendors what is missing, and fetches nothing already under `packages/`. It never rewrites `Quill.yaml`, never clears a folder, and removes nothing, so fonts and packages you laid yourself stay, and so does a package the plate no longer imports. `render` fetches nothing, and names this command in the hint of an import of a `@preview` package the quill lacks or a family adopt carries; any other family's hint names `assets/fonts/`.

```sh
npx quillmark adopt                           # top up the quill at or above the working directory
```

Nothing is written unless the quill renders. A directory holding `packages/` and no `Quill.yaml` is refused, as is a main file other than the plate `Quill.yaml` names, a `--name` other than its name, an `--out` that is not empty, a Universe package that is a library with no template, and a package outside `@preview`.

## Several quills

```
my-forms/
  quills/
    letter/0.1.0/      Quill.yaml, plate.typ
    letter/1.0.0/
    memo/0.0.1/
  app.yaml             optional: the app's name, theme and limits
  app.css              optional: the app's theme
```

Several quills, or several versions of one, live in a `quills/` folder, each at `quills/<name>/<x.y.z>/` with `quill.name` and `quill.version` in its `Quill.yaml` saying the same. A released version stays, so a document pinned to it keeps resolving; a version below `0.1.0` is a draft, which `check` and `serve --watch` include and `serve`, `build` and `pack` leave out unless given `--drafts`, naming each in a warning. A folder of drafts alone is refused by those three, since what they would serve or write holds no quill. Nothing else in the folder's directory is read: a `Quiver.yaml` left from an earlier release draws a warning from `check` and can be deleted.

## Looking at it

`serve --watch` is what you **look at**: it packs what you name, drafts included, serves the app over it with the author's controls, and repacks whenever you save. The page follows each repack with the document you have open. A lone quill opens with nothing to pick; a `.quill` is served as it is, unwatched. A quill that does not load is left out with its diagnostics rather than stopping the server, since one mid-edit often does not.

```sh
npx quillmark serve --watch --open             # the quill or quills/ folder you are in
npx quillmark serve -w letter.quill            # a packed quill, as it is
```

**The author's page** is the Quillmark App with the author's controls around it. Its head names the site after the `name` and `description` in `app.yaml`, and the tab after the directory where the file gives no name. Pick a quill, edit, watch it paint, read the errors: `quillmark check` answers _does it work_, the page answers _what is it like to use_. The address bar names what is on screen (`?quill=showcase@1.0.0`), so a link goes to a quill; `?quill=showcase` and `?quill=showcase@1.0` resolve the way `getQuill` resolves them, and a version that is not served opens the newest of its quill with a line saying so. **Edit source** is the document's canonical markdown, out and back in, and **Download PDF** is the page itself, named as the API names it (`invoice-0.1.0.pdf`), rendered from the compile the preview is painting; **Download Word** beside it writes the same compile as a `.docx` for a Typst quill. Nothing it holds outlives the tab, so it has no drawer, file or link to share.

`render` is the same look without a browser, for a script or an agent in a loop. It renders through the engine and fonts `check` renders through, and prints each file it writes:

```sh
npx quillmark render letter -o letter.png         # the example where the quill declares one, one PNG a page
npx quillmark render letter@0.1 --blank           # the blank form, as letter.pdf
npx quillmark render draft.md -f docx             # a document of your own, as draft.docx beside it
npx quillmark render quills/letter/0.1.0 draft.md -o out.pdf
```

Without `-o`, the file lands beside the document, or in the working directory named after the quill, except that it never becomes part of the quill: run from inside one, `render` writes into the quill's `out/`, which no load or pack reads. A file you write into the quill yourself, as `-o paper.docx` does, is part of it unless `quill.exclude` in `Quill.yaml` lists it. Pages of PNG or SVG are numbered, `out-1.png`, `out-2.png`. A render to the same `-o` removes the pages an earlier one left that it did not write, so the files beside it are this render's. The warnings the document and the render carry print to stderr, and a document that does not render fails with its diagnostics.

## Gating

`check` is what you are **blocked on**: it runs in CI and fails the build.

```sh
npx quillmark check
```

Given a quill, it loads it and renders its three documents: the empty one, with every field absent; the blank form a reader starts from; and its example document where it declares one, the blank form with every field's `example:` and every kind's `body.example` committed. Given a `quills/` folder, or run inside one, it does that for every version of every quill, drafts included. Any diagnostic `quill.validate` raises on the example fails the quill, a warning included: every value in it is yours to fix. A root `example.md` is an ordinary file the quill does not read, and the gate warns while one remains.

Given documents, it holds each to its quill's schema instead, printing every diagnostic; `--regions` also renders each one and lists the filled fields no click on the page reaches.

A failure prints every diagnostic as `quillmark render` does, with its code, `file:line:col` and hint. A pass prints the warnings it carried beneath it, a font the plate names but nothing bundles among them; `--strict` fails on them. `--json` prints them as one report for an agent or a CI step to read.

On vitest, jest or `node:test`, spawn the bin rather than rebuilding the loop against the library. The gate stays one implementation, and the case gates what CI gates:

```ts
import { execFileSync } from 'node:child_process';

it('gates the quills', () => {
	execFileSync('quillmark', ['check'], { stdio: 'inherit' });
});
```

## Building a quill with Claude Code

The `quillmark` plugin turns one to three example documents, or a Typst template, into a quill, and opens it under `serve --watch`:

```
/plugin marketplace add birdorbs/quillmark-js
/plugin install quillmark@quillmark
```

Then ask for a quill and hand it the examples as PDFs, or run `/quillmark:make-quill`.

It also wraps a Typst template you already have. Name the template on Typst Universe or hand it the project, or run `/quillmark:wrap-typst`: `quillmark adopt` lays the template in the quill unchanged, its arguments become the form's fields, and the quill's example renders the page the template's own example does. A paper wraps as a letter does, its title block the fields and its prose the body; what Markdown has no form for, such as a figure with a reference or a bibliography, is left out of the body and reported.

The commands, the references and the make-quill method ship in this package under [`skill/`](skill/README.md), and the plugin reads them with `npx quillmark docs`, so they match the quillmark that runs; an agent outside Claude Code follows the same pages.

## Shipping a static site

`build` writes the Quillmark App as a static site into `dist/`, for a host that serves files and runs nothing: the same page `serve` serves, without the API. It takes a quill, a `.quill` or a `quills/` folder, and is optional, since `serve` needs no build. `dist/` lands at a `quills/` folder's root, or in the working directory, except inside a lone quill, where it lands in `out/dist/`, which the quill never carries. Of `app.yaml` it reads the name, the quills, `drafts` and the `web` keys.

```sh
npx quillmark check && npx quillmark build
```

| Path                     |                                                         |
| ------------------------ | ------------------------------------------------------- |
| `index.html`, `assets/*` | the client, with the site's name stamped into the page  |
| `quiver/`                | the packed quills, where the client looks               |
| `app.css`                | the theme, empty when none is given                     |
| `carried.json`           | the quiver, fonts and wasm releases the client carries  |
| `.quillmark-output`      | the mark that lets the next `build` clear the directory |

**`dist/` is served, not opened.** Opened from disk, its `index.html` is a blank page, since a browser runs no module script and makes no fetch from a `file://` page. Any static server works; Python's serves it on this machine, from the directory holding `dist/`:

```sh
python3 -m http.server -d dist -b 127.0.0.1    # http://127.0.0.1:8000/
```

**`--single-file` is the app for someone with no server.** `build --single-file` writes one `index.html`, beside the mark, with the client, the quills, the fonts and the wasm inside it, about 20 MB, most of it the render engine, and it opens by a double-click. It keeps documents in the browser as the served app does, and **Save as file** is how they travel; it offers no **Copy link**, since a page on disk has no address another person can open.

```sh
npx quillmark check && npx quillmark build --single-file    # dist/index.html, one file
```

**The gate runs first, here and in every recipe below.** `build` packs files and renders none of them, so a quill whose plate does not compile builds cleanly and reports itself in the client.

**`--drafts` packs the versions below `0.1.0` too.** Without it `build` leaves a `quills/` folder's drafts out, as a deployment should, names each it left out, and refuses a folder of drafts alone, whose deploy would be a blank page; with it a deploy is a preview of the folder as it stands, prototypes included. A quill named on its own is built whatever its version.

**No base path to configure.** The page resolves its assets and its quills relative to the page's own address, so one build serves a root, a subpath (`https://you.github.io/forms/`) and a preview URL with no rebuild, and a `?quill=` link needs no rewrite rule. Serve a subpath with its trailing `/`, which every static host redirects a directory to. `serve` answers with the cache headers below, so the app run locally meets the rules a deploy will.

### What a host owes it

Four rules, the same on every host:

| Rule                                          | Why                                                                                                                                      |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| serve `assets/*` immutable                    | hash-named, so revalidating one can only return 304: a wasted round-trip per asset per visit                                             |
| do not cache `quiver/quiver.json` at the edge | the one name the loader reads that carries no digest, and a stale one pins readers to old quills                                         |
| a missing path is a 404                       | an SPA fallback — the commonest default there is — answers 200 with the client's HTML, which the loader refuses as not the file it named |
| serve over https                              | nothing checks the artifact's bytes against their names, so the channel is what answers a corrupted or substituted one                   |

The second rule covers the edge alone. The browser layer is the loader's own — `quiver.json` fetched `no-cache`, every digest-carrying name `force-cache` — so a host that sets no cache header at all is already correct there. An edge serving one generation's `quiver.json` after the next has shipped is the one staleness the addressing cannot catch.

On Vercel, a `vercel.json` at the repository root is the whole of it — a missing path is already a 404 and everything but `assets/*` already revalidates:

```json
{
	"$schema": "https://openapi.vercel.sh/vercel.json",
	"buildCommand": "npx quillmark check && npx quillmark build",
	"outputDirectory": "dist",
	"headers": [
		{
			"source": "/assets/(.*)",
			"headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
		}
	]
}
```

Netlify takes the same shape in a root `netlify.toml`: `[build]` for the command and the publish directory, one `[[headers]]` block for `assets/*`. On a host reading `_headers` or `_redirects` out of the served directory itself, write them after the build rather than committing them — `build` clears what it writes, so a file placed there beforehand is gone before the deploy uploads.

For GitHub Pages, the build is the gate, `quillmark build` and an artifact upload:

```yaml
# .github/workflows/app.yml
name: App
on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: npx quillmark@latest check
      - run: npx quillmark@latest build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

Keep the deploy in your own repository, as above: nothing outside it then holds `pages: write`.

A deploy is frozen at a commit, so the repack loop is the local one, over a working tree.

## Pinning a release

`@latest` takes the newest release on every run; a version in its place, `quillmark@0.200`, holds one. An unversioned `npx quillmark` takes the newest release whose `engines` admits the running Node, or the one a project installs.

```sh
npm install --save-dev quillmark
```

A project that wants every machine and CI run on one release pins quillmark and nothing else. quillmark carries `@quillmark/quiver`, `@quillmark/fonts` and `@quillmark/wasm` at exact versions, and its client is built against those same three, so what `check` renders, what `serve --watch` shows and what a deploy serves are one release. Upgrading quillmark upgrades all of it. A built site's `dist/carried.json` names the versions, and each release's notes say the same in one line. CI then runs `npm ci` first and names no version, so it runs the release the project installs:

```yaml
- run: npm ci
- run: npx quillmark check
- run: npx quillmark build
```

## Packing it

`pack` writes what a host or an app loads:

```sh
npx quillmark pack                            # in a quill: out/<name>-<version>.quill
npx quillmark pack letter -o letter.quill     # one quill of a quills/ folder
npx quillmark pack -o public/quills           # a quills/ folder: quiver.json and a .quill per quill
```

A `.quill` is the quill's whole tree in one file, fonts included, and `pack` prints how many files it holds and their size, the file every Quillmark runtime reads (`Quill.fromBundle`, the native CLI). A `quills/` folder packs into the directory `-o` names, which it clears first, as `build` does: `quiver.json` and one `.quill` per quill, what `@quillmark/quiver`'s `Quiver.fromBuiltUrl` loads. `serve` and `build` lay the app over these; a site of your own design instead is a shell on `@quillmark/svelte`'s `createWorkspace` ([A shell on the workspace](../svelte/README.md#a-shell-on-the-workspace)), over what `pack` writes.

Nothing `pack` or `build` lays by default becomes part of a quill. `out/` at a quill's root is never part of it, so `pack` run inside a lone quill writes its `.quill` there and `build` its site to `out/dist/`. Everything else in the directory is the quill: a file over 32 MiB, or a tree past 64 MiB or 2048 files, is refused by name.

`build` and a `quills/` folder's `pack` clear the directory they write, so they clear only one quillmark wrote. Each leaves a `.quillmark-output` file in it, and clears a directory that is missing, empty, holds that file, or is a site, a single file or a pack an earlier quillmark wrote; any other is refused, naming what it holds, unless given `--empty-out-dir`. An `--out` that is, or contains, the source, the working directory or your home directory is refused even then, and so is the filesystem root, a repository's root, and a `build` into a quill's own directory outside its `out/`. Everything that can refuse, a quill the packer refuses above all, is read before the clear, so a refused build leaves the last one standing.

## Reference

A verb acts on what you name: a quill's directory or `.quill` file, a directory holding `quills/`, a document for `check` and `render` (`letter.md`, whose `$quill:` line names its quill), or a quill's name (`letter`, `letter@0.1`) in the enclosing `quills/` folder. Named nothing, it acts on the quill or `quills/` folder the working directory is in, found by walking up as cargo finds a package; the walk takes a `quills/` only where it holds a quill. A quill needs no folder: a directory holding `Quill.yaml` does everything on its own. An argument with a `/` or a file extension is a path and a bare word a name, so `./letter` forces the path.

`render` and `check` share their grammar with the native [`qmcli`](https://github.com/birdorbs/quillmark/blob/main/crates/bindings/cli/README.md#installation) binary, which renders without Node, and every native invocation means the same here.

| Verb                                 | What it does                                                                           |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| `quillmark init [<dir>]`             | lay a new quill, named after the directory, or after `<name>/<x.y.z>/`                 |
| `quillmark adopt [<source>]`         | make a Typst project, or a Typst Universe template, a quill, or top one up             |
| `quillmark check [target] [doc.md…]` | the gate: a quill renders, or documents fit their quill's schema                       |
| `quillmark render [target] [doc.md]` | render a quill's example, its blank form or a document to one file                     |
| `quillmark serve [target]`           | run the Quillmark App over the target: its web page and REST API; `-w` repacks on save |
| `quillmark pack [target]`            | write one quill as a `.quill`, or a `quills/` folder as a built quiver into `-o`       |
| `quillmark build [target]`           | write the Quillmark App as a static site into `dist/`; `serve` needs no build          |
| `quillmark docs [<page>]`            | print the reference for building a quill, or list its pages                            |

| Flag                   | Verbs                                               |                                                                                                                                                                                                                                         |
| ---------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-o`, `--out <file>`   | `render`                                            | the file to write, its extension picking the format; `-o -` writes to stdout                                                                                                                                                            |
| `-f`, `--format <fmt>` | `render`                                            | `pdf`, `docx`, `png` or `svg`, for when there is no `-o`; `pdf` by default                                                                                                                                                              |
| `--blank`              | `render`                                            | the blank form rather than the example                                                                                                                                                                                                  |
| `--font <file>`        | `render`                                            | a font file added to the font suite; repeat for more                                                                                                                                                                                    |
| `--today <date>`       | `render`                                            | the `YYYY-MM-DD` a `today` date renders as, the local date by default                                                                                                                                                                   |
| `--ppi <n>`            | `render`                                            | pixels per inch for PNG, 144 by default                                                                                                                                                                                                 |
| `--title <text>`       | `render`                                            | the PDF and Word document title                                                                                                                                                                                                         |
| `--attachments <dir>`  | `render`                                            | the directory an image's `src` names a file in: the document's own by default, none for the example or blank form; a `src` is an attachment key, a relative path to a file inside it, and one that is no key warns `image::invalid_key` |
| `--strict`             | `check`                                             | fail on a warning, not only on an error                                                                                                                                                                                                 |
| `--regions`            | `check`                                             | render each document and report the filled fields no click on the page reaches                                                                                                                                                          |
| `-o`, `--out <file>`   | `pack`                                              | one quill's `.quill`, `<name>-<version>.quill` in the working directory by default, or in the quill's `out/` inside it                                                                                                                  |
| `-o`, `--out <dir>`    | `pack`                                              | a `quills/` folder's built quiver, `quiver.json` and a `.quill` per quill; required                                                                                                                                                     |
| `-o`, `--out <dir>`    | `build`                                             | the deploy directory: `dist` at a `quills/` folder, `out/dist` in a lone quill, else `dist` in the working directory                                                                                                                    |
| `-o`, `--out <dir>`    | `adopt`                                             | where the quill is laid; without one a project on disk is adopted where it stands, and a Universe template is laid in a new directory named after the quill                                                                             |
| `--name <name>`        | `adopt`                                             | the quill's name, the package's or the project directory's in `snake_case` by default                                                                                                                                                   |
| `--empty-out-dir`      | `build`, `pack`                                     | clear `-o` even when it holds files quillmark did not write, which is refused without it                                                                                                                                                |
| `-D`, `--drafts`       | `build`, `pack`, `serve`                            | admit versions below `0.1.0` from a `quills/` folder; `check` renders every version, and `serve --watch` always packs them                                                                                                              |
| `-w`, `--watch`        | `serve`                                             | repack and reload the page on every save, with drafts and the author's controls; a quill that does not load is shown rather than fatal                                                                                                  |
| `-p`, `--port <n>`     | `serve`                                             | the `PORT` variable, else `listen.port` in `app.yaml`, else `4175`                                                                                                                                                                      |
| `--host <addr>`        | `serve`                                             | the address to bind, `127.0.0.1` by default; any other prints that there is no authentication                                                                                                                                           |
| `--config <file>`      | `serve`, `build`                                    | the app's `app.yaml`, `app.yaml` in the working directory by default                                                                                                                                                                    |
| `--allow-host <name>`  | `serve`                                             | answer under this hostname as well as localhost, for a forwarded port or a proxy; may be repeated                                                                                                                                       |
| `--open`               | `serve`                                             | open the page in your browser                                                                                                                                                                                                           |
| `--json`               | `init`, `adopt`, `check`, `render`, `pack`, `build` | print one object, `ok`, `files`, `diagnostics` and `next`, and nothing else                                                                                                                                                             |

Every verb exits `0` when it is done, `1` when the thing it checked or rendered is wrong, and `2` when the invocation is wrong, `app.yaml` and `app.css` included. A verb refuses a flag it does not take, an old spelling fails with a line naming its replacement (`preview` names `serve`, `studio` names `serve --watch`, `build quiver` names `pack`), `quillmark <verb> --help` prints that verb alone, and `quillmark --version` prints the version.

Give us a star if this was useful: https://github.com/birdorbs/quillmark

# quillkit

The quill author's toolchain: one command over a quiver's whole life. Start one, gate it, look at it, and build it into a studio for its authors.

Quillmark is pre-1.0. Its [stability statement](https://github.com/birdorbs/quillmark#status) says what any release can change and what every release keeps.

A quiver is a collection of quills, and a quill is a document format: the fields a document fills in and the Typst plate that prints them. [Creating Quills](https://quillmark.dev/quills/creating-quills/) walks through the quiver `init` writes, one file at a time, and the [Glossary](https://quillmark.dev/getting-started/glossary/) defines the rest of the terms.

## From a Typst project

```sh
npx quillkit adopt main.typ
npx quillkit render -o paper.docx
```

Run in a Typst project's directory, `adopt` makes the project a quill where it stands and `render` writes it as a Word file. [Adopting a Typst project](#adopting-a-typst-project) says what `adopt` lays.

## Start

```sh
npx quillkit@latest init my-quiver
cd my-quiver
npm install
npx quillkit serve --open
```

`init` lays a new quiver: `Quiver.yaml`, one quill under `quills/letter/0.1.0/` (`Quill.yaml`, `plate.typ`), and a `package.json` whose one devDependency is quillkit. The quill passes `quillkit check` and builds as laid, declaring `CC0-1.0` as its `license` until you name your own; rename it and edit from there. A directory already holding a `Quiver.yaml` or `quills/` is refused rather than merged into, and a `package.json` already there is left alone, with the install line printed instead.

`@latest` names the release outright. An unversioned `npx quillkit` takes the newest release whose `engines` admits the running Node.

## Install

```sh
npm install --save-dev quillkit
```

That is the whole install. quillkit carries `@quillmark/quiver` and `quillmark` at exact versions, and its client is built against those same two, so what `check` renders, what `serve` shows and what a deploy serves are one release. Upgrading quillkit upgrades all of it. `dist/client/carried.json` names the versions, and each release's notes say the same in one line.

## The verbs

A verb acts on what you name: a quill's directory or `.quill` file, a quiver's directory, a document (`letter.md`, whose `$quill:` line names its quill), or a quill's name (`letter`, `letter@0.1`) in the enclosing quiver. Named nothing, it acts on the quill or quiver the working directory is in, found by walking up as cargo finds a package. A quill needs no quiver: a directory holding `Quill.yaml` renders and checks on its own. An argument with a `/` or a file extension is a path and a bare word a name, so `./letter` forces the path.

`render` and `check` share their grammar with the native `quillmark` binary, and every native invocation means the same here.

| Verb                                | What it does                                                        |
| ----------------------------------- | ------------------------------------------------------------------- |
| `quillkit init [<dir>]`             | lay a new quiver holding one starter quill                          |
| `quillkit adopt <source>`           | make a Typst project, or a Typst Universe template, a quill         |
| `quillkit check [target] [doc.md…]` | the gate: a quill renders, or documents fit their quill's schema    |
| `quillkit render [target] [doc.md]` | render a quill's example, its blank form or a document to one file  |
| `quillkit serve [quiver\|studio]`   | pack the enclosing quiver, serve the target over it, repack on save |
| `quillkit build [quiver\|studio]`   | lay the target's deploy into `dist/`                                |
| `quillkit preview`                  | serve the build in `dist/` the way a static host will               |

| Flag                   | Verbs                                       |                                                                                                          |
| ---------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `-o`, `--out <file>`   | `render`                                    | the file to write, its extension picking the format; `-o -` writes to stdout                             |
| `-f`, `--format <fmt>` | `render`                                    | `pdf`, `docx`, `png` or `svg`, for when there is no `-o`; `pdf` by default                               |
| `--blank`              | `render`                                    | the blank form rather than the example                                                                   |
| `--font <file>`        | `render`                                    | a font file added to the font suite; repeat for more                                                     |
| `--today <date>`       | `render`                                    | the `YYYY-MM-DD` a `today` date renders as, the local date by default                                    |
| `--ppi <n>`            | `render`                                    | pixels per inch for PNG, 144 by default                                                                  |
| `--title <text>`       | `render`                                    | the PDF and Word document title                                                                          |
| `--strict`             | `check`                                     | fail on a warning, not only on an error                                                                  |
| `--regions`            | `check`                                     | render each document and report the filled fields no click on the page reaches                           |
| `-o`, `--out <dir>`    | `build`, `preview`                          | the deploy directory, `dist` in the quiver by default                                                    |
| `-o`, `--out <dir>`    | `adopt`                                     | where the quill is laid; a project on disk is adopted where it stands without one                        |
| `--name <name>`        | `adopt`                                     | the quill's name, the package's or the project directory's in `snake_case` by default                    |
| `-D`, `--drafts`       | `build`                                     | admit versions below `0.1.0` to the deploy; `check` renders every version, and `serve` always packs them |
| `-p`, `--port <n>`     | `serve`, `preview`                          | `5174` for `serve`, `4174` for `preview`                                                                 |
| `--open`               | `serve`, `preview`                          | open the page in your browser                                                                            |
| `--json`               | `init`, `adopt`, `check`, `render`, `build` | print one object, `ok`, `files`, `diagnostics` and `next`, and nothing else                              |

Every verb exits `0` when it is done, `1` when the thing it checked or rendered is wrong, and `2` when the invocation is wrong. A verb refuses a flag it does not take, an old spelling fails with a line naming its replacement, `quillkit <verb> --help` prints that verb alone, and `quillkit --version` prints the version.

## Adopting a Typst project

`adopt` makes a quill of Typst you already have, kept as written. Name a project's main file, or a template on [Typst Universe](https://typst.app/universe/), whose own example project is laid:

```sh
npx quillkit adopt @preview/basic-resume -o quills/basic_resume/0.0.1
npx quillkit adopt ../thesis/main.typ -o quills/thesis/0.0.1
npx quillkit adopt main.typ                  # where the project stands
npx quillkit render basic_resume --blank -o resume.docx
```

The quill has no fields: its plate is the project's main file, and its one document is the page the project prints, as a PDF or a Word file. `adopt` fetches each `@preview` package the project imports, and each of theirs, from Typst Universe into `packages/`, and copies the fonts the Typst CLI carries into `assets/fonts/` where the project sets text in them, with their licence texts. Libertinus Serif, Typst's default, is the `@quillmark/fonts` suite's Latin subset, so a character outside Latin falls back to another face and no semibold is carried. It reads no installed font: a family nothing supplies is reported, and its files are yours to put in `assets/fonts/`. It prints each package's licence and warns where one names none; following them is yours.

Nothing is written unless the quill renders. A directory already holding `Quill.yaml` or `packages/` is refused, as is an `--out` that is not empty, a Universe package that is a library with no template, and a package outside `@preview`.

## Gating

`check` is what you are **blocked on**: it runs in CI and fails the build.

```jsonc
// package.json
{
	"scripts": { "test": "quillkit check" }
}
```

Given a quill, it loads it and renders its three documents: the empty one, with every field absent; the blank form a reader starts from; and its example document where it declares one, the blank form with every field's `example:` and every kind's `body.example` committed. Given a quiver, or run inside one, it does that for every version of every quill, drafts included. Any diagnostic `quill.validate` raises on the example fails the quill, a warning included: every value in it is yours to fix. A root `example.md` is an ordinary file the quill does not read, and the gate warns while one remains.

Given documents, it holds each to its quill's schema instead, printing every diagnostic; `--regions` also renders each one and lists the filled fields no click on the page reaches.

A failure prints every diagnostic as `quillmark render` does, with its code, `file:line:col` and hint. A pass prints the warnings it carried beneath it, a font the plate names but nothing bundles among them; `--strict` fails on them. `--json` prints them as one report for an agent or a CI step to read.

On vitest, jest or `node:test`, spawn the bin rather than rebuilding the loop against the library. The gate stays one implementation, and the case gates what CI gates:

```ts
import { execFileSync } from 'node:child_process';

it('gates the quiver', () => {
	execFileSync('quillkit', ['check'], { stdio: 'inherit' });
});
```

## Looking at it

`serve` is what you **look at**: it packs your quiver, drafts included, serves studio over it, and repacks whenever you save. Studio follows each repack with the document you have open.

```sh
npx quillkit serve --open
```

**Studio** is for authors. Pick a quill, edit, watch it paint, read the errors: `quillkit check` answers _does it work_, studio answers _what is it like to use_. The address bar names what is on screen (`?quill=showcase@1.0.0`), so a link goes to a quill; `?quill=showcase` and `?quill=showcase@1.0` resolve the way `getQuill` resolves them. **Edit source** is the document's canonical markdown, out and back in, and **Download PDF** is the page itself, rendered from the compile the preview is painting; **Download Word** beside it writes the same compile as a `.docx` for a Typst quill. Nothing it holds outlives the tab.

`render` is the same look without a browser, for a script or an agent in a loop. It renders through the engine and fonts `check` renders through, and prints each file it writes:

```sh
npx quillkit render letter -o letter.png         # the example where the quill declares one, one PNG a page
npx quillkit render letter@0.1 --blank           # the blank form, as letter.pdf
npx quillkit render draft.md -f docx             # a document of your own, as draft.docx beside it
npx quillkit render quills/letter/0.1.0 draft.md -o out.pdf
```

Without `-o`, the file lands beside the document, or in the working directory named after the quill. Pages of PNG or SVG are numbered, `out-1.png`, `out-2.png`. The warnings the document and the render carry print to stderr, and a document that does not render fails with its diagnostics.

A site where the people filling your forms in use them is a shell of your own on `@quillmark/svelte`'s `createWorkspace` ([A shell on the workspace](../svelte/README.md#a-shell-on-the-workspace)), over a quiver `build quiver` lays.

## Shipping it

`build` writes the arrangement a static host serves into `dist/`:

```sh
npx quillkit check && npx quillkit build
npx quillkit preview
```

| Path                     | Target       |                                         |
| ------------------------ | ------------ | --------------------------------------- |
| `index.html`, `assets/*` | studio       | the client                              |
| `quiver/`                | every target | the packed quiver, where a client looks |

**The gate runs first, here and in every recipe below.** `build` packs files and renders none of them, so a quill whose plate does not compile builds cleanly and reports itself in the client.

**`--drafts` packs the versions below `0.1.0` too.** Without it `build` takes quiver's draft floor, as a deployment should; with it a studio deploy is a preview of the quiver as it stands, prototypes included.

**No base path to configure.** Studio resolves its assets and its quiver relative to the page's own address, so one build serves a root, a subpath (`https://you.github.io/forms/`) and a preview URL with no rebuild, and a `?quill=` link needs no rewrite rule. Serve a subpath with its trailing `/`, which every static host redirects a directory to. `preview` serves `dist/` with the cache headers below, so a deploy is looked at under the rules it will meet.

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
	"buildCommand": "quillkit check && quillkit build",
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

For GitHub Pages, the build is the gate, `quillkit build` and an artifact upload:

```yaml
# .github/workflows/studio.yml
name: Studio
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
          node-version: '24'
          cache: npm
      - run: npm ci
      - run: npx quillkit check
      - run: npx quillkit build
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

**If your quiver is not an npm project** (a `Quiver.yaml` and `quills/` with no `package.json`), install the tool for the run and drop the `npm ci`:

```yaml
- run: npm install --no-save quillkit
- run: npx quillkit check
- run: npx quillkit build
```

That takes whatever quillkit is current, where a `package.json` would pin it.

A deployed quiver is frozen at a commit, so the repack loop is the local one, over a working tree.

## Building a quill with Claude Code

The `quillmark` plugin turns one to three example documents, or a Typst template, into a quill, and opens it in studio:

```
/plugin marketplace add birdorbs/quillmark-js
/plugin install quillmark@quillmark
```

Then ask for a quill and hand it the examples as PDFs, or run `/quillmark:make-quill`.

It also wraps a Typst template you already have. Name the template on Typst Universe or hand it the project, or run `/quillmark:wrap-typst`: `quillkit adopt` lays the template in the quill unchanged, its arguments become the form's fields, and the quill's example renders the page the template's own example does. A template whose documents need Typst in the body, such as figures with references or a bibliography, stays a Typst project.

The plugin holds the method; the commands and references it follows ship in this package under [`skill/`](skill/README.md), so they match the quillkit your quiver pins.

## Refusals

`build` clears what it writes, so an `--out` that is, or contains, your quiver or the working directory is refused rather than deleted. Everything that can refuse, a quill the packer refuses above all, is read before the clear, so a refused build leaves the last one standing.

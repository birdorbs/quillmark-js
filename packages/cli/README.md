# quillmark

`npx quillmark` turns a document template into a form people fill in, and renders what they enter as a PDF or Word file. It creates the template, checks it, and runs Quillmark App over it: a web page for people and an HTTP API for code.

The template is a quill: a directory holding `Quill.yaml`, which declares the fields, and a layout that prints them, in Typst or over an existing PDF form. [Concepts](https://quillmark.dev/getting-started/concepts/) defines the other terms.

It needs Node 22 or later. `npx` runs it without installing anything.

## Quick start

```sh
npx quillmark@latest init my-letter
cd my-letter
npx quillmark serve --watch --open
```

`init` writes a one-page letter, and `serve --watch` opens its form beside the page, redrawn each time you save a file. From here:

- **Make it yours.** Edit `Quill.yaml` and `plate.typ` with the page open. [Creating Quills](https://quillmark.dev/quills/creating-quills/) builds one a file at a time.
- **Give it to people.** [Deploy Quillmark App](https://quillmark.dev/app/deploy/).
- **Let Claude Code build it** [from your examples](#building-a-quill-with-claude-code).

## Adopting a Typst project

A Typst project you already have becomes a quill where it stands:

```sh
npx quillmark adopt main.typ
npx quillmark render -f docx                  # the page, as a Word file
```

```sh
npx quillmark adopt @preview/basic-resume     # a template from Typst Universe
```

The main file is kept as you wrote it. `adopt` adds the packages it imports and the fonts the Typst CLI carries, so the quill renders the same on any machine. A render never uses the fonts installed on your machine. If `adopt` names a font it could not supply, put that font's files in `assets/fonts/`. Everything in the directory becomes the quill, so move out what does not belong to it. Run `adopt` again after you add an import or a font.

An adopted quill has no fields yet. [Wrap a Typst Template](https://quillmark.dev/quills/wrapping-typst-templates/) adds them. If a Word file comes out wrong, [send it](https://github.com/birdorbs/quillmark/discussions/2651).

## Adopting a PDF form

A PDF form, fillable or XFA, becomes a quill that fills the form's own fields:

```sh
npx quillmark adopt leave-request.pdf
npx quillmark serve leave_request --watch --open
```

`adopt` lays the quill in a new directory named after the file, or where `-o` names, such as `-o quills/leave/0.1.0`, and leaves your PDF as it is. It prints each font it substituted and each thing it could not carry over. The field names come from the form, so rename the unclear ones: a field's key in `Quill.yaml`, and the `schema_field` that names it in `Form.yaml`. [PDF Form Quills](https://quillmark.dev/quills/acroform-backend/) describes the files.

## Building a quill with Claude Code

The `quillmark` plugin makes a quill from one to three example documents, or from a Typst template:

```
/plugin marketplace add birdorbs/quillmark-js
/plugin install quillmark@quillmark
```

Then ask for a quill and attach the examples as PDFs. [Build a Quill with Claude Code](https://quillmark.dev/quills/claude-code/) says what to expect. Another agent can follow the same method, which `npx quillmark docs make-quill` prints.

## Running the app

```sh
npx quillmark check && npx quillmark serve --open    # http://localhost:4175/
```

`serve` needs no build and no config. Several quills go in a `quills/` folder, each at `quills/<name>/<version>/`, and `serve` runs over all of them. **It has no authentication.** It answers only your machine until you give it `--host`, and past that it belongs behind a proxy or on a private network.

For a host that only serves files, `build` writes the same page as a static site, without the API. `build --single-file` writes it as one HTML file that opens from disk. [Deploy Quillmark App](https://quillmark.dev/app/deploy/) covers both.

## Checking and rendering

`check` renders the quill empty, as its blank form and as its example. It fails on any error, and on any warning the example draws. Run it in CI:

```sh
npx quillmark check --strict                  # fail on warnings too
npx quillmark check letter.md                 # a document, against its quill's fields
npx quillmark render letter.md -o letter.pdf  # .docx, .png and .svg work too
```

A script reads the exit code: `0` is done, `1` means the quill or the document is wrong, `2` means the command is wrong. With `--json`, `init`, `adopt`, `check`, `render`, `pack` and `build` print one object: `ok`, `files`, `diagnostics` (each with its `severity`, `code`, `message`, and the `path` of the field or the `file` and `line` at fault) and, where there is one, the `next` command.

## Pinning a release

```sh
npm install --save-dev quillmark
```

Do this in a project, so every machine and CI run use one release. The package carries the engine, the fonts and the web page at versions built together, so pin nothing else.

## Reference

`npx quillmark <verb> --help` lists every option.

| Verb                             | What it does                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------- |
| `init [<dir>]`                   | Start a new quill                                                                 |
| `adopt [<source>]`               | Make a Typst project, a Typst Universe template or a PDF form a quill             |
| `check [<quill>] [<doc.md> ...]` | Check that a quill renders, or that documents fit their quill                     |
| `render [<quill>] [<doc.md>]`    | Render an example, a blank form or a document                                     |
| `serve [<quills>]`               | Run Quillmark App: the web page and the API                                       |
| `build [<quill>]`                | Write the app as a static site                                                    |
| `pack [<quill>]`                 | Pack a quill into one `.quill` file, or a `quills/` folder for an app of your own |
| `schema [<quill>]`               | Print the quill's fields as a JSON Schema, for a model to fill in                 |
| `docs [<page>]`                  | Print the guides and reference, offline                                           |

A verb works on the quill you are in, unless you name one: a directory, a `.quill` file, or a name in your `quills/` folder. `letter` and `letter@0.1` are names, `./letter` is a path.

---

Pre-1.0: any release can change the API. [What that means](https://quillmark.dev/getting-started/why/#stability). Source and issues: [birdorbs/quillmark](https://github.com/birdorbs/quillmark).

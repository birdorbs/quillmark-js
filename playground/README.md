# playground

The public playground at [play.quillmark.dev](https://play.quillmark.dev/): Quillmark App over four everyday quills, a static site that renders in the visitor's browser. `.github/workflows/deploy-playground.yml` deploys it on every push to `main`, built from this repository's own packages, so it runs the engine the workspace pins.

`npm run playground`, after `npm run build`, fetches the quills kept elsewhere, gates all four with `quillmark check` and builds the site into `playground/dist/`. `scripts/playground.mjs` adds what the app does not write: Quillmark's logo as the favicon, the link-preview tags and the files in `static/`.

`letter` is kept here, a fuller letter than the one `quillmark init` lays. `invoice` and `paper` are quillmark's fixtures in `crates/fixtures/resources/quills/`, and `resume` is `classic_resume` in [quillmark-gallery](https://github.com/birdorbs/quillmark-gallery). `SOURCES` in `scripts/playground.mjs` names the commit each repository is fetched at. A change to a quill is made there and shows here once `SOURCES` names a commit that has it, with no release between. `paper` is `ieee_paper`, and `resume` and `paper` are names that sort after `invoice`: the app opens on the first quill by name, so `invoice` leads.

`app.yaml` turns `web.save` off, so a first-time visitor meets the live editor, its page and a picker over the four quills, and the site keeps nothing they type.

`app.yaml` opens `paper` on `documents/keplers-third-law.md`, the paper quillmark.dev's demo opens on, with each section in a card of its own: the quill's own example holds one card of each kind, so one section.

`static/404.html` forwards an address the playground does not serve to its front page with the query and the fragment, which can name a document. The build lays it as `playground.html` too, an address linked from outside the repository.

Each quill has an address of its own, `/invoice`, `/letter`, `/paper` and `/resume`: a page the build writes that forwards to the app on that quill's example.

[play.quillmark.dev/charged-ieee](https://play.quillmark.dev/charged-ieee) opens `paper` on a second document, `documents/charged-ieee.md`: the sample paper of Typst's [charged-ieee](https://typst.app/universe/package/charged-ieee) template, which is MIT-0, without its figure. It forwards to `/#d=charged-ieee`, and the build writes the document to `api/links/charged-ieee`, the file the app fetches for that link. The build fails when the document no longer fits the quill.

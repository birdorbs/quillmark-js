# playground

The public playground at [play.quillmark.dev](https://play.quillmark.dev/): Quillmark App over four everyday quills, a static site that renders in the visitor's browser. `.github/workflows/deploy-playground.yml` deploys it on every push to `main`, built from this repository's own packages, so it runs the engine the workspace pins.

`npm run playground`, after `npm run build`, gates the quills with `quillmark check` and builds the site into `playground/dist/`. `scripts/playground.mjs` adds what the app does not write: the link-preview tags and the files in `static/`.

`invoice` and `status_report` are copies of quillmark's fixtures in `crates/fixtures/resources/quills/`, `status_report` with a description for readers and `invoice` opening as sent rather than paid, so the amount due answers a visitor's first edit. `letter` is a fuller letter than the one `quillmark init` lays. `paper` is the `ieee_paper` fixture opening on the paper the quillmark.dev home page shows, under a name that sorts after `invoice`. The app opens on the first quill by name, so `invoice` leads.

`app.yaml` turns `web.documents` off, so a first-time visitor meets the live editor, its page and a picker over the four quills, and the site keeps nothing they type.

`static/404.html` forwards an address the playground does not serve to its front page with the query and the fragment, which can carry a document. The build lays it as `playground.html` too, an address linked from outside the repository.

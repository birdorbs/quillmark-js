# playground

The public playground at [play.quillmark.dev](https://play.quillmark.dev/): Quillmark App over four everyday quills, a static site that renders in the visitor's browser. `.github/workflows/deploy-playground.yml` deploys it on every push to `main`, built from this repository's own packages, so it runs the engine the workspace pins.

`npm run playground`, after `npm run build`, fetches quillmark's quills, gates all four with `quillmark check` and builds the site into `playground/dist/`. `scripts/playground.mjs` adds what the app does not write: the link-preview tags and the files in `static/`.

`letter` is kept here, a fuller letter than the one `quillmark init` lays. `invoice`, `status_report` and `paper` are quillmark's fixtures in `crates/fixtures/resources/quills/`, fetched from GitHub at the commit `QUILLMARK` names in `scripts/playground.mjs`. A change to one is made there and shows here once `QUILLMARK` names a commit that has it, with no quillmark release between. `paper` is `ieee_paper` under a name that sorts after `invoice`: the app opens on the first quill by name, so `invoice` leads.

`app.yaml` turns `web.documents` off, so a first-time visitor meets the live editor, its page and a picker over the four quills, and the site keeps nothing they type.

`static/404.html` forwards an address the playground does not serve to its front page with the query and the fragment, which can carry a document. The build lays it as `playground.html` too, an address linked from outside the repository.

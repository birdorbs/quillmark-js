# Contributing

## Questions, bugs, and ideas

- A bug, in these packages or in the engine they wrap: an issue on [birdorbs/quillmark](https://github.com/birdorbs/quillmark/issues/new/choose) naming the package and its version, with the smallest steps that reproduce it.
- A change larger than a fix: open an issue before the pull request, so its shape is agreed before it is built. Quillmark's [stability statement](https://quillmark.dev/getting-started/why/#stability) says what a release can change.

## Development

Node 24 or later. Run everything from the root:

```sh
npm install          # one install, every package
npm run dev          # the development harness, from source
npm run dev:app      # Quillmark App's page, from source
npm run playground   # play.quillmark.dev, after `npm run build`, into playground/dist
npm run gate:fast    # lint, types and the checks that need no build
npm test             # every package's suite, after `npm run build`
npm run gate         # all of it
```

[`package.json`](package.json) lists the `check:*` scripts, and each opens with what it enforces. [`TESTING.md`](TESTING.md) says what earns a test a place, and [`fixtures/README.md`](fixtures/README.md) what the packages are tested against.

## Pull requests

A pull request passes `npm run gate`, which CI runs with `check:pack`. A change to a published package keeps the rules in its `prose/INVARIANTS.md` and adds an entry under `## Unreleased` in its `CHANGELOG.md`. [`CLAUDE.md`](CLAUDE.md) binds human contributors and AI agents alike. An AI-assisted pull request is welcome on the same terms as any other: its author has run the gate, can explain each change, and answers review.

## License

A contribution is licensed under the Apache License 2.0 in [`LICENSE`](LICENSE), as its section 5 provides, with no further terms and no separate agreement to sign. The font files `@quillmark/fonts` bundles keep their upstream licenses, and a font file contributed to it comes under its own.

# @quillmark/quiver invariants

The rules a change to `@quillmark/quiver` must keep, the reason behind each, and the designs already weighed and rejected. The loaders, `build` and `getQuill` are walked through in the [README](../README.md) and documented in tsdoc. A rule belongs here only if a capable reader of the code would plausibly break it, and a change that breaks one updates this page in the same commit, with the new reason.

## Loaders

**The class stays browser-pure.** The `/node` factories are free functions, so a bundler drops what a consumer does not call. Every export names `default` beside `import`, because a tool resolving this package from a consumer's tree walks the exports map under CJS conditions.

## Build

**`build` owns `out` outright, and refuses an `out` that is or contains the source or the working directory, or that is part of the source**, since that deletion is one keystroke away and unrecoverable. Both sides are compared with their links followed, because a deletion follows them too. A path inside a single quill where nothing stands yet, or an earlier build does, is taken: the CLI packs beside the quill's `out/`. A directory there that holds no build is refused even when it is empty.

**The generation lands whole.** A build is assembled in a sibling minted for it (`<out>.build-…`) and swapped in by renames, so a client reading mid-build never sees a `quiver.json` naming bundles that have not landed. The property belongs here because the directory is this function's and no caller can close a window inside it. A failed swap puts the previous generation back: the worst case is a torn read, never both generations lost. Rejected: siblings of a fixed name, which a build has to clear before it writes, and which may be a directory of the caller's, another build's stage, or the last good generation an earlier swap could not put back.

## The index

**`quiver.json` is the one name fetched `no-cache`.** Every other name carries a digest of what it names, so it is fetched `force-cache` and can never be stale. The same split is what a host owes the layer above, stated for a deploy in quillmark.dev's [Deploy Quillmark App](https://quillmark.dev/app/deploy/#a-static-site).

**The format is read before anything else is believed.** Skew is the ordinary case: a collection is packed by whatever copy the author's CI installs and read by the copy frozen inside each client. A reader skips fields it does not know, so an addition an older reader can do without keeps the format; a change an older reader would misread or refuse moves it, and a reader refuses any format but its own with the fix named.

**A tab outlives a generation.** A client that booted on the previous `quiver.json` may ask for names the next build deleted, so a failed read rereads the index once and retries under the entry it now names.

## Quills

**`getQuill` is the seam**, and its cache the only cache. It is the only way to obtain a quill and holds one instance per canonical ref for the quiver's lifetime, coalescing concurrent calls, so a quill it returns is borrowed: shared with every caller for that ref, and never the caller's to free. It awaits the WASM gate itself, so instantiating the core is not a precondition a consumer has to know.

**A quill's tree is the one Quillmark's own directory loader reads**: `.git`, `target`, `node_modules` and `out` at its root, any `.gitignore`, and what the root `Quill.yaml`'s `quill.exclude` lists are left out, asked of the engine's own matcher (`Quill.excludeOf`) so no second implementation of gitignore patterns disagrees, a symlink is passed over and never followed, and a tree past the `.quill` budget is refused by the file that crosses it, before that file is read. A quill packed here and the same directory under the native CLI are one quill, a lone quill that is its own repository packs no history, and the CLI reads every quill and every project `adopt` lays one around through `readQuillTree`, so no second walk disagrees.

## Boundaries

**This package produces quills; `@quillmark/wasm` renders them.** The handles pass to the engine untouched. The `Quill`, `Document` and `Engine` types are not re-exported: they come from the `@quillmark/wasm` peer, the one installed copy whose memory every handle indexes into (`check:deps`).

**This package has no verb, and its version is a format number.** The verbs a quill author types are quillmark's, which carries this package at an exact version. `build` writes the format and `fromBuiltUrl` reads it, so a release here is a release of the format, and a CLI change must not move it.

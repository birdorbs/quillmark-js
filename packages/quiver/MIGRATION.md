# Migrating `@quillmark/quiver`

Upgrade notes for the latest breaking range. The [CHANGELOG](CHANGELOG.md) is the full record, earlier ranges included; this page is the subset that breaks a working consumer, ordered by how late you find out.

## 0.41 → 0.42

### Rebuild every artifact

`quiver.json` states format 4 and carries no `name` or `description`. A format-3 artifact under 0.42 is refused as `quiver_invalid` naming the rebuild, and a 0.42 artifact under an older reader naming the upgrade. Re-run `build`. A quillkit (now quillmark) deploy moves with the quillkit release that carries 0.42.

### Delete `Quiver.yaml`

A source quiver is a directory holding `quills/`, and nothing else in it is read. `fromDir` on a directory with no `quills/` throws `transport_error`. A package that exposed `./Quiver.yaml` in its `exports` for consumers to resolve its root exposes `./package.json` instead, and a consumer resolves `<specifier>/package.json`.

### `name` and `description` are gone

`Quiver.name`, `Quiver.description` and `QuiverError.quiverName` no longer exist; a page that showed a collection's name takes it from wherever the collection is described, its `package.json` for an npm package. `resolve` and `getQuill` read past a `<collection>.` prefix and resolve the bare name, so a ref prefixed with another collection's name resolves where it was `quill_not_found`.

## 0.38 → 0.39

### Rebuild every artifact

A built quiver is `quiver.json` beside one `<name>@<x.y.z>.<digest>.quill` bundle per quill, each carrying its quill's fonts; `fonts/` is gone, and `quiver.json` and `latest.json` state format 3. A format-2 artifact under 0.39 is refused as `quiver_invalid` naming the rebuild; a 0.39 artifact under an older reader is refused with the upgrade named. Re-run `build`; nothing in the source layout changes.

`quillkit` (now `quillmark`) packs and reads with the `@quillmark/quiver` it carries, so a quillkit deploy moves to format 3 with the quillkit release that carries 0.39, and nothing in the collection pins this package.

A host rule naming `fonts/*` or `*.zip` under a built quiver names `*.quill` now. A server whose static handler types files by extension serves `.quill` as `application/vnd.quillmark.quill+zip` or `application/octet-stream`; the loader reads the bytes whatever the type.

### Runtime, not build time

**A quill whose tree holds a file name the `.quill` format refuses fails `build`**: one that holds `\`, `:` or NUL, which a filesystem on Linux or macOS allows. Rename the file.

**A bundle the `.quill` format refuses fails `getQuill` with the `QuillmarkError` `Quill.fromBundle` throws**, its diagnostic a `quill::bundle_*` code, where an over-budget or misnamed entry was a `QuiverError` coded `quiver_invalid`. Code that sorts a `getQuill` failure by `QuiverError.code` reads `diagnostics` off the error `isQuillmarkError` narrows. The `@quillmark/wasm` peer floor is `>=0.133.0-0`.

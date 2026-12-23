# @quillmark/quiver

Loads a collection of [Quillmark](https://quillmark.dev/) quills in Node or the browser. A quill is a document template, and a quiver is a folder of them, by name and version. Given a stored document, the quiver finds the quill it was written for.

Use it when your own app offers several quills, or several versions of one. For a single quill, `Quill.fromBundle` in `@quillmark/wasm` is enough.

## Install

```sh
npm install @quillmark/quiver @quillmark/wasm
```

## Loading a quiver

A quiver starts as a source folder, with each quill at `quills/<name>/<x.y.z>/`. A browser cannot list a folder, so `build` packs it into static files. Pick the loader for what you have:

| Loader                         | Reads                                                      | Import                   |
| ------------------------------ | ---------------------------------------------------------- | ------------------------ |
| `fromDir(path)`                | the source folder                                          | `@quillmark/quiver/node` |
| `fromBuiltDir(path)`           | a build, on disk                                           | `@quillmark/quiver/node` |
| `Quiver.fromBuiltUrl(url)`     | a build, over HTTP                                         | `@quillmark/quiver`      |
| `Quiver.fromBuiltFiles(files)` | a build, in memory, for a serverless function with no disk | `@quillmark/quiver`      |

### In Node

```ts
import { Engine, init } from '@quillmark/wasm';
import { fromDir } from '@quillmark/quiver/node';

const quiver = await fromDir('./my-quiver');
const engine = new Engine();

const { Document } = await init();
const doc = Document.parse(markdown);
const quill = await quiver.getQuill(doc.quillRef);
const result = await engine.render(quill, doc, { format: 'pdf' });
```

If the quiver is an npm package, find its folder from your own module:

```ts
import { createRequire } from 'node:module';
import { dirname } from 'node:path';

const root = dirname(createRequire(import.meta.url).resolve('@org/my-quiver/package.json'));
```

`getQuill` takes `memo` for the newest version, `memo@1.0` for the newest `1.0.z`, or `memo@1.0.0` for that one. It loads each quill once and hands every caller the same instance, so **never call `free()` on a quill it returns**. To own one, take `Quill.fromTree(quill.toTree())`.

### In the browser

Pack the folder when you build your app, and serve the output:

```ts
import { build } from '@quillmark/quiver/node';

await build('./my-quiver', './public/quills');
```

`build` replaces the output directory and deletes whatever was in it, so give it a directory of its own. It leaves out [drafts](https://quillmark.dev/quills/versioning/#drafts), versions below `0.1.0`, unless you pass `{ drafts: true }`. `fromDir` does load drafts, so a quill that works in Node can be missing from the build.

```ts
import { Quiver } from '@quillmark/quiver';

const quiver = await Quiver.fromBuiltUrl('/quills/');
```

From there, `getQuill` works as it does in Node. Every file but `quiver.json` is named by its content, so a CDN can cache those forever. Never let it cache `quiver.json`, or readers stay on the old quills.

## What a quiver is trusted to be

**Loading a quill lets the engine run its layout, and nothing sandboxes it.** Load quivers you would take as a dependency, pinned like one. Downloaded files are not checked against their names, so serve them over `https`.

## Errors

A `QuiverError` has a `code`: `invalid_ref`, `quill_not_found`, `quiver_invalid` or `transport_error`. A quill that is itself broken makes `getQuill` throw a `QuillmarkError` with its `diagnostics` instead.

## Authoring a quiver

```
my-quiver/
  package.json
  quills/
    memo/1.0.0/
      Quill.yaml
      plate.typ
```

The directory names match the `name` and `version` in each `Quill.yaml`. If `package.json` has an `exports` map, it must expose `./package.json`, or consumers cannot find the folder:

```json
{
	"files": ["quills"],
	"exports": { "./package.json": "./package.json" }
}
```

To write, check and preview the quills, use [`npx quillmark`](../cli).

---

Pre-1.0: any release can change the API. [What that means](https://quillmark.dev/getting-started/why/#stability).

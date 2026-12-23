# @quillmark/fonts

The fonts a writer can choose for text in a [Quillmark](https://quillmark.dev/) document. A document stores a font by its family name, so every client that loads this package prints that text the same way. A template's own layout does not read them: [it carries its fonts itself](https://quillmark.dev/quills/typst-backend/#fonts).

| Family           | Stands in for                             |
| ---------------- | ----------------------------------------- |
| TeXGyreTermes    | Times New Roman. Pickers show "Termes"    |
| Arimo            | Arial and Helvetica                       |
| Cousine          | Courier New                               |
| Caladea          | Cambria                                   |
| Gelasio          | Georgia                                   |
| TeXGyreSchola    | Century Schoolbook. Pickers show "Schola" |
| Libertinus Serif | Typst's default text font                 |
| Cinzel           | inscription capitals                      |
| DejaVu Sans      | a wide humanist sans                      |
| Inter            | a sans for screens                        |
| JetBrains Mono   | a monospace for code                      |

Each family has regular, bold, italic and bold italic, except Cinzel, which has regular and bold. All of it is about 2.6 MB. The files cover Latin text only: another script falls back to another font.

## Install

```sh
npm install @quillmark/fonts @quillmark/wasm
```

```ts
import { loadSuite } from '@quillmark/fonts';
import { Engine } from '@quillmark/wasm';

const engine = new Engine({ fonts: await loadSuite() });
```

- **In Node**, import `loadSuite` from `@quillmark/fonts/node`, which reads the files from disk.
- **Under Vite 7**, the dev server separates the module from the font files. Exclude both packages:

  ```js
  export default defineConfig({
  	optimizeDeps: { exclude: ['@quillmark/wasm', '@quillmark/fonts'] }
  });
  ```

- **Start `loadSuite()` early.** The first page waits for it.
- **Serve the files with brotli.** The engine reads TTF and OTF only, so there is no smaller WOFF2 to send.

Your own fonts go after the suite: `[...(await loadSuite()), ...mine]`. Another client that opens the document will not have them, and prints that text in a fallback font.

## In the editor

`@quillmark/svelte`'s editor offers the fonts you hand it. `LABELS` holds the names to show for families whose own name reads badly:

```svelte
<script lang="ts">
	import type { FontFace } from '@quillmark/wasm';
	import { LABELS } from '@quillmark/fonts';

	let fonts = $state.raw<FontFace[]>([]);
	engine.fontFaces(quill).then((faces) => (fonts = faces));
</script>

<VisualEditor {doc} {quill} {fonts} fontLabels={LABELS} />
```

## What a version promises

Stored documents depend on these names and shapes. A family is renamed or removed, and a font file changed, only in a breaking version. Until 1.0 that is a minor version. A new family is not breaking.

`FAMILIES` lists the families, and `@quillmark/fonts/manifest.json` describes every file. The Node entry also has `typstFonts()` and `texGyreFonts()`, for tools that copy the fonts Typst projects expect into a quill.

## Licences and provenance

The code is Apache-2.0. The fonts are subsets of their upstream releases, each with its licence beside it as `files/<Family>-<Licence>.txt`: the SIL Open Font License 1.1, except the GUST Font License for the two TeX Gyre families and the Bitstream Vera licence for DejaVu Sans. The manifest records each upstream source. Font names are trademarks of their holders, used here to name their fonts.

---

Pre-1.0: any release can change the API. [What that means](https://quillmark.dev/getting-started/why/#stability).

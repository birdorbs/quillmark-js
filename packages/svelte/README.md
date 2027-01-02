# @quillmark/svelte

A live editor and a page preview for [Quillmark](https://quillmark.dev/) documents, as Svelte 5 components. You give them a document and its template, called a quill. The editor shows formatted text, tables and equations as people write them, checks each field the quill declares, and sits beside the page it prints.

[Try it on quillmark.dev](https://quillmark.dev/embed/editor/).

Use this package to put the editor inside your own Svelte app. To give people the editor with no app of your own, run [Quillmark App](https://quillmark.dev/app/), which is these components already assembled. In another framework, link to Quillmark App or [build a form over `@quillmark/wasm`](https://github.com/birdorbs/quillmark/blob/main/crates/bindings/wasm/README.md#a-form-of-your-own).

## Install

```sh
npm install @quillmark/svelte @quillmark/wasm @quillmark/fonts
```

`@quillmark/wasm` and `@quillmark/fonts` load files that sit beside their modules. The Vite 7 dev server moves the modules and not the files, so exclude both, or the engine fails to load:

```js
// vite.config.js
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [svelte()],
	optimizeDeps: { exclude: ['@quillmark/wasm', '@quillmark/fonts'] }
});
```

## A shell on the workspace

Pack a quill where your app serves static files. This makes one to start from:

```sh
npx quillmark init letter
npx quillmark pack ./letter -o public/letter.quill
```

This component opens it, saves every edit in the browser and downloads the page as a PDF. `createWorkspace` opens the session behind the editor, compiles as the writer types and links the editor to the page.

```svelte
<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { Engine } from '@quillmark/wasm';
	import { loadSuite } from '@quillmark/fonts';
	import { createWorkspace, init, Preview, VisualEditor } from '@quillmark/svelte';
	import type { EditorChange, Workspace, WorkspaceState } from '@quillmark/svelte';

	let editor = $state.raw<ReturnType<typeof VisualEditor>>();
	let preview = $state.raw<ReturnType<typeof Preview>>();
	let ws = $state.raw<Workspace>();
	let now = $state.raw<WorkspaceState>();

	const engine = loadSuite().then((fonts) => new Engine({ fonts }));

	async function open(): Promise<Workspace> {
		const [{ Document, Quill }, file] = await Promise.all([init(), fetch('/letter.quill')]);
		const quill = Quill.fromBundle(new Uint8Array(await file.arrayBuffer()));
		const stored = localStorage.getItem('letter');
		const doc = stored ? Document.fromStored(stored) : quill.seedDocument();
		quill.conform(doc);
		ws = createWorkspace({
			engine,
			quill,
			doc,
			editor: () => editor,
			preview: () => preview,
			onState: (next) => (now = next)
		});
		now = ws.state;
		return ws;
	}

	const opened = open();
	onDestroy(async () => {
		const { dispose, doc, quill } = await opened;
		await dispose(tick);
		doc.free();
		quill.free();
	});

	function edited(change: EditorChange): void {
		if (!ws) return;
		ws.editor.onChange(change);
		localStorage.setItem('letter', ws.doc.toStored());
	}

	async function download(): Promise<void> {
		const pdf = await ws?.render('pdf');
		if (!pdf) return;
		const href = URL.createObjectURL(new Blob([pdf.bytes as BlobPart], { type: pdf.mimeType }));
		Object.assign(document.createElement('a'), { href, download: 'letter.pdf' }).click();
		setTimeout(() => URL.revokeObjectURL(href));
	}
</script>

{#if ws && now}
	<button type="button" onclick={download}>Download PDF</button>
	{#if now.status === 'refused'}<p role="alert">{now.refused[0]?.message}</p>{/if}
	<div class="panes">
		<VisualEditor
			bind:this={editor}
			class="qm-pane"
			doc={ws.doc}
			quill={ws.quill}
			diagnostics={now.diagnostics}
			{...ws.editor}
			onChange={edited}
		/>
		{#if now.session}
			<Preview bind:this={preview} session={now.session} {...ws.preview} />
		{/if}
	</div>
{/if}

<style>
	.panes {
		display: grid;
		grid-template-columns: 1fr 1fr;
		height: 90vh;
	}
</style>
```

One workspace is one document. To open another, mount the component again with `{#key}`. `Preview` takes a new `session` in place but reads its other props once, so give it a `{#key}` too if its language can change.

## What stays yours

- **Storage.** `doc.toStored()` is what to save, and `Document.fromStored()` reads it back. Call `quill.conform(doc)` before you save it again, which brings a document an older version saved up to its quill.
- **Choosing the quill.** A stored document names its quill as `name@version` in `doc.quillRef`, and your code maps that to a `Quill`. [`@quillmark/quiver`](../quiver) does it for a collection of quills. A quill it hands you is shared, so never free it.
- **Freeing what you made.** The workspace frees only its session. Free the document and the quill after `dispose` resolves.
- **The page around it.** The components fill the box you put them in. [THEMING.md](THEMING.md) has the colours, the layout classes and an optional stylesheet.

## Pick your surfaces

| You want                                                 | Use                                                                                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| An editor over a document                                | `VisualEditor`. It needs no session, so it shows before the engine has loaded                                          |
| The page beside it                                       | `Preview`                                                                                                              |
| A page to look at, with no editor                        | `Preview` from `@quillmark/svelte/preview`, which leaves the editor's code out of your bundle                          |
| Images in documents                                      | `attachments`, a store you write, on both `createWorkspace` and `VisualEditor`. Without one, writers cannot add images |
| References open beside the text, not in a dialog         | `beside` on `VisualEditor`, returning the preview's pane                                                               |
| Typing that a long document does not slow down           | `WorkerEngine` from `@quillmark/wasm` in place of `Engine`, below                                                      |
| A choice of fonts                                        | `fonts`, from `engine.fontFaces(quill)`                                                                                |
| An assistant's edits, accepted or rejected by the writer | `review`, below                                                                                                        |
| Several people in one document                           | [`@quillmark/collab`](../collab)                                                                                       |

Experimental: `Fill` in place of `Preview` puts a control over each box of a PDF form's page, and needs a session from an `Engine`. It can change or go in any release, and [Quillmark App](../cli) does not use it. To fill in a PDF form, use `VisualEditor` beside `Preview`, as for any quill.

Code that mounts no component, such as a worker or a server, imports `init` from `@quillmark/wasm` instead of from here.

## Compile in a Web Worker

A compile holds the page's thread, so in a long document or on a slow machine a key can land late. `new WorkerEngine({ fonts })` in place of `new Engine({ fonts })` compiles and draws the page in a Web Worker, and the rest of the shell stays as it is. A shell with no workspace awaits each update: `preview.refresh(await session.update(doc))`. If your site sets a Content-Security-Policy, allow `worker-src 'self'`.

## Review

`review` takes a list of proposed changes and draws each one where it belongs in the editor, with Accept and Reject. `proposalsBetween` makes that list from a copy of the document that something else edited:

```ts
const base = doc.clone(); // when the assistant is asked
const answer = base.clone(); // the assistant edits this copy
const { items } = proposalsBetween(quill, base, answer);
review = items;
```

Accepting an item writes it to the document as if the writer had typed it, and undo takes it back. What the writer typed in the meantime is kept, and a proposal that meets it is marked as outdated. On a workspace, the preview shows the page with every open proposal applied, and `render` gives that page as a file, so a download or a print is what the writer sees. The document holds none of them until they are accepted, so save and share from the document. Set the list when an answer arrives and leave it set until the next: undo reopens an answered item only while the list holds it. For the bar over a review, give `reviewBar` a function returning a box of yours: the editor draws two steps, the current change's place, Reject all and Accept all in it while a change is open. ⌘⇧↵ presses Accept all while the bar stands, and `reviewNote` adds a few words of yours after the count. Without it there is no bar, and you build your own from `stepReview`, `answerReview` and `onReviewDrawn`. `proposalsBetween` also returns `moved`, the cards the answer moved, which the editor does not draw. To offer "undo everything", save `doc.toStored()` before you set it.

## Undo

⌘Z or Ctrl+Z anywhere in the editor takes back the writer's last edit, wherever in the document it was, and shows it. For a phone, draw two buttons: `editor.undo()` and `editor.redo()` do it, and `onHistory` says when each has something to do. With `onHistory` set, removing a row shows no Undo message of its own, while deleting a card still shows one, which names what went. A button that calls `preventDefault()` on `pointerdown` and `mousedown` leaves the caret, and the phone's keyboard, where they were.

When several people edit, undo takes back only what this writer did. Report each change another writer makes with `applyExternal`, `applyCardOps` and `refresh`, as [`@quillmark/collab`](../collab) does. The history lasts as long as the component is mounted over one document.

## Papers

A body holds what an academic paper is made of: figures with captions, equations, footnotes, citations and cross-references. The writer types `/` to insert a figure, an equation, a footnote or a reference and `@` to point at a work in the bibliography or at a figure, table, equation or heading in any card, or at a card that prints its title, and never types a label.

Whether a reference names anything is the engine's answer, so the editor needs each compile's `diagnostics`. A workspace passes them. The `@` menu offers works when the quill declares `document.bibliography`, and ends with **New reference**, which opens the list, adds a work and cites it. **Reference** in the `/` menu opens the same menu. A press on a citation offers **Edit source**, which opens the list on that work. The page draws a **References** button only while a work has a problem. `/` offers an image when you pass `attachments`.

## Customizing

| To change                              | Use                                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| How it looks, light and dark included  | [THEMING.md](THEMING.md)                                                                             |
| Size and place                         | The `class` and `style` props                                                                        |
| The cards of one kind                  | `[data-qm-card="<kind>"]` in your CSS                                                                |
| The words on screen, or their language | `strings`, on each component. Screen readers read some of them, so translate them all                |
| The text of an error                   | `formatDiagnostic`                                                                                   |
| Which options of a choice are offered  | `enumOptionAllowed` and `enumDisallowed`                                                             |
| How fields are grouped and laid out    | The quill's own `ui` hints ([UI hints](https://quillmark.dev/quills/quill-yaml-reference/#ui-hints)) |

### What is closed, and why

These have no setting:

- The control drawn for each field type, the icons, and the DOM inside a component.
- Keyboard shortcuts. `editorShortcuts()` lists them for a help screen.
- What one undo takes back, and how many are kept.

[INVARIANTS](prose/INVARIANTS.md) records the reasons. If something you need is missing, [open an issue](https://github.com/birdorbs/quillmark/issues) that says what you are building.

## Untrusted documents

A document may come from someone you do not know. Its text becomes DOM nodes and never markup, so it cannot inject a tag. A link is live only for `http`, `https`, `mailto`, `tel` and `ftp`, or with no scheme. The document also names its quill, and the engine executes a quill's layout, so your mapping from `doc.quillRef` is what limits it to quills you trust.

## Reference

The types are the reference, and your editor shows them: `VisualEditorProps`, `VisualEditorVerbs` (what `bind:this` reaches), `PreviewController`, `Workspace`, `FillOptions`, `ReviewItem`. Every component reports a failure it recovered from through `onError`, with a code from `EditorErrorCode`.

---

Pre-1.0: any release can change the API. [What that means](https://quillmark.dev/getting-started/why/#stability).

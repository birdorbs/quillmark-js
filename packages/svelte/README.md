# @quillmark/svelte

Editor + live-preview components for [Quillmark](https://quillmark.dev/) WASM consumers. A WYSIWYG **VisualEditor**, and a canvas **Preview** that paints the compiled document and round-trips clicks to the editor, over one `@quillmark/wasm` session. Vanilla-TS cores with thin Svelte 5 wrappers.

[Quillmark](https://github.com/birdorbs/quillmark)'s [stability statement](https://github.com/birdorbs/quillmark#status) says what any release can change and what every release keeps.

## Install

```sh
npm install @quillmark/svelte
```

`svelte@^5.33` and `@quillmark/wasm` are peer dependencies: the session's handles cross the package boundary, so the consumer supplies the one copy both sides mint them from.

## Entries

A page imports from the root. `/preview` imports less where less is the point, and the preset is a stylesheet.

| Import                      | What it is                                                                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@quillmark/svelte`         | Everything a page mounts: `<VisualEditor>`, `<Preview>` and `createPreview`, `<Fill>` and `createFill`, review and wording, `init`, the `DocPath`/`Place` address vocabulary and `EditorError` channel the surfaces share, and `createWorkspace` for a shell. |
| `@quillmark/svelte/preview` | `createPreview` and `<Preview>`, with `init` and the shared address and error types, for a page that only displays a document. It reaches nothing editor-side, so the page ships no ProseMirror.                                                              |
| `@quillmark/svelte/preset`  | The opt-in stylesheet for the page around a surface ([THEMING.md](THEMING.md)).                                                                                                                                                                               |

Code with no page, a worker or a plain Node server, mounts no surface, so it imports `init` from `@quillmark/wasm` directly: this package's entries reach the surfaces' stylesheets. Tree-shaking the root is no substitute for `/preview`: the package is `sideEffects: true`, since its components import stylesheets, so a bundler keeps what the root reaches.

## Open a session

The **consumer** owns the session and the handles, and drives every edit; the surfaces are views over it. The handles come from the `@quillmark/wasm` peer, never re-exported here.

```ts
import { Engine } from '@quillmark/wasm';
import { init } from '@quillmark/svelte';

// Quill and Document are exported only through init().
const { Quill, Document } = await init();

const quill = Quill.fromTree(tree); // tree: Map<string, Uint8Array> of the quill dir

// A NEW document: seeded from the quill's schema.
const doc = quill.seedDocument();

// An EXISTING document: parsed back from what you stored.
const doc = Document.parse(markdown); // canonical Quillmark markdown
const doc = Document.fromStored(json); // the versioned storage DTO (`doc.toStored()`)

const session = await new Engine().open(quill, doc);
// free() on teardown the handles you MINTED: this quill, this doc, this session.
```

`<VisualEditor>` needs no session, and the first `open` loads the render build, so a host that mounts the editor over `doc` and `quill` first shows it without waiting on that load. The session opens behind it: `await engine.load(quill)`, then `engine.open(quill, doc)`, so its first compile reads what was typed meanwhile ([INVARIANTS.md](prose/INVARIANTS.md#hosting)).

## A shell on the workspace

`createWorkspace` is the glue a shell over the two surfaces writes, packaged as one opt-in policy: it opens the session behind the editor, compiles each edit (a structure op at once, prose and field edits once 120 ms pass without another), merges the diagnostics for the editor, compiles an open review's projection for the preview ([Review](#review)), bridges the caret both ways, latches a backend trap, and tears down in order. The surfaces keep their own contracts under it, and a shell that wants another policy wires them itself ([Recompiling](#recompiling), [The caret bridge](#the-caret-bridge)). One workspace is one document, and it frees only the session it opened. This is the whole of a shell:

```svelte
<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import type { Document, Engine, Quill } from '@quillmark/wasm';
	import { createWorkspace, Preview, VisualEditor } from '@quillmark/svelte';

	interface Props {
		engine: Engine | Promise<Engine>;
		quill: Quill;
		/** Handed over: the shell frees it once the workspace has freed its session. */
		doc: Document;
	}

	const { engine, quill, doc }: Props = $props();

	let editor = $state.raw<ReturnType<typeof VisualEditor>>();
	let preview = $state.raw<ReturnType<typeof Preview>>();

	// One workspace per document: a parent swaps documents with `{#key doc}`.
	const ws = untrack(() =>
		createWorkspace({
			engine,
			quill,
			doc,
			editor: () => editor,
			preview: () => preview,
			onState: (next) => (now = next)
		})
	);
	let now = $state.raw(ws.state);

	onDestroy(() => void ws.dispose(tick).then(() => doc.free()));

	async function download(): Promise<void> {
		const file = await ws.render('pdf');
		if (!file) return;
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: file.mimeType }));
		a.download = 'document.pdf';
		document.body.append(a);
		a.click();
		// The browser may read the file after `click` returns.
		setTimeout(() => {
			a.remove();
			URL.revokeObjectURL(a.href);
		});
	}
</script>

<button type="button" onclick={download}>Download PDF</button>
{#if now.status === 'refused'}
	<p role="alert">{now.refused[0]?.message}</p>
{/if}
<VisualEditor bind:this={editor} {doc} {quill} diagnostics={now.diagnostics} {...ws.editor} />
{#if now.session}
	<Preview bind:this={preview} session={now.session} {...ws.preview} />
{/if}
```

A host that opens several documents keys this shell on the document and guards its own open with a counter, so a load that lands after a later one frees its document rather than mounting it.

`ws.editor` and `ws.preview` are handler objects: spread them, or call one from a handler of the shell's own, as one that also saves each edit does with `onChange={(change) => { save(); ws.editor.onChange(change); }}`. The surfaces are read through getters because a preview mounts only once a session stands, so its ref arrives late. `onState` hands over a new `state` on every change: the `session` to mount the preview over, `diagnostics` for the editor, `formats` the backend emits, `review`, which is `none`, `shown` (the preview compiles the open review's projection) or `failed` (the projection did not compile, so the preview shows the document), and `status`, which is `opening`, `ready`, `refused` (the engine refused the last open or compile with `refused`; a session that stands still paints its last good compile, and the next edit after a refused open opens again), `paint-failed` (until the next edit) or `trapped`. `diagnostics` takes the shell's own as a getter, merged once each at every compile.

`trapped` is terminal: the render build trapped (`runtime::backend_trapped`), so its state is undefined, the session is dropped for the preview to unmount and then freed, and nothing compiles or opens again until the page reloads; editing continues, on the core build. The engine latches the trap for its build, so a workspace standing beside the one that trapped, or created after it, meets the trap at its next call and ends `trapped` too, as does one whose host met the trap outside it.

`ws.wrote(structural)` is the door for a write the shell made to the document itself: `true` compiles at once, as a card operation does, and otherwise the compile debounces as a keystroke's. `ws.flush()` runs a pending compile now and resolves once the page is current, for a shell that marks the page. `ws.render(format)` compiles a pending edit, waits on the open, and resolves `undefined` where the document does not compile, so a download is the document in hand, never a proposal the reader has not accepted, even while the preview shows one. `ws.doc` and `ws.quill` are the handles the editor mounts over. `ws.dispose(unmounted)` hands `onState` a state with no session, awaits `unmounted` so the surfaces go first, then frees the session.

Storage, choosing the quill, switching documents, the review list and collaboration stay the shell's.

## The quill resolves from the document

A stored document carries none of its quill's bytes, only a reference: `doc.quillRef` is `name@version`, persisted in the markdown itself. Resolution is **host code**: read the ref, map it to a `Quill`, open. No surface resolves, so one resolution per document holds by construction.

```ts
const doc = Document.parse(stored); // Document, from the gate above
const quill = await registry.getQuill(doc.quillRef); // your ref → Quill mapping
const session = await new Engine().open(quill, doc);
```

`@quillmark/quiver` is one such registry, and the quill it hands back is **borrowed**: it is cached per ref and shared with every caller, so freeing it strands the next one.

Opening a document that names a **different** quill is the same sequence, in order: resolve the new ref, swap the editor's props, free the replaced handles that were yours to free, then open the next session behind the editor. `<VisualEditor>` re-keys itself on the new `doc` (see below); `<Preview>` takes the new `session` in place, keeping the reader's zoom and scroll.

## What a document is trusted to be

**A `Document` may be one its reader did not write** — an import, a shared file, a row from a multi-tenant store — and two properties hold over one regardless. Markdown becomes typed nodes and then DOM, never a markup string: this package has no `{@html}`, no `innerHTML` and no `eval`, so a document's text cannot become tags. And a link renders as one only for `http`, `https`, `mailto`, `tel`, `ftp`, or a value naming no scheme at all; every other scheme draws as an inert span, on the editable surface and in the tips card that paints `$ext.editor.tips` outside any `contenteditable`. That gate is the render's rather than the model's, so a refused href stays on the mark and round-trips: opening a document never edits it.

What stays yours is the text edge and the ref. The markdown is the host's at both ends, and `doc.quillRef` is the **document's** own — a stored file names the quill that opens it, so the ref → `Quill` mapping above is what bounds which templates it can reach.

## Preview

`createPreview` supplies the layer the session omits: viewport, DOM, DPR, click mapping. It is a pure view: it never calls `session.apply`; you drive the edit and hand it the resulting `ChangeSet`.

```ts
import { createPreview } from '@quillmark/svelte';

const preview = createPreview(session, {
	container: document.querySelector('#preview')!,
	onPick: (at) => {
		/* a click resolved to an address, with a caret where the compile has one */
	},
	onError: (err) => {
		/* a page paint the backend refused; the preview shows its error state either way */
	}
});

// after an edit lands on `doc`, from any source:
preview.refresh(session.update(doc)); // repaint dirtyPages ∩ visible
```

In Svelte, `<Preview {session} onPick={…} />` exposes the same verbs (`refresh`, `scrollToField`, `focusPosition`, `washField`, `markField`, `endFollow`, `setZoom`, `zoom`, `layers`, `paperAt`, `keepClear`) via `bind:this`.

`<Preview>` takes a new `session` in place: the pages repaint from it, and the zoom, the scroll and the followed caret stand (`setSession` on the controller). Every other prop binds **once**, at mount: swapping `margin`, `onPick`, `onError`, `strings` or `onLayers` in place changes nothing on screen and reports `rebind-ignored` through `onError` at `dev` severity, naming the prop. Remount to change those; drive in-place edits through `refresh(change)`. `class` and `style` land on the root element and stay live.

### A plane over each page

`preview.layers()` lends one empty element per page, over its raster and under the preview's own tints, for a host that draws on the page. A plane scales with its page: it is a query container, so a length in `cqw` inside it follows every zoom with no script. It takes no pointer itself, so a click between the host's elements still reaches `onPick`, and a click or a resting pointer on one of them is the host's alone. `onLayers` hands the planes over again whenever the pages under them are rebuilt, at a page count that changed or a session that was swapped. A page is an `img` to a screen reader, and a `group` while its plane holds anything, since an image's children are dropped.

Three verbs serve a host that draws there. `zoom()` reads the zoom the pages hold to, `undefined` at the default fit, for a host that zooms and puts the reader's zoom back. `paperAt(page, x, y)` is the colour drawn at a point in PDF points, for a cover that matches the page. `keepClear({ top, bottom })` stands the zoom pill over a strip the host lays across the pane's foot, and `keepClear(undefined)` puts it back.

## Fill

`<Fill>` is the page as the place a reader answers: a `<Preview>` with a control over every box the session's backend reports (`session.widgets()`), which today is an acroform quill's form fields. A quill whose backend reports none gets a plain preview. Each box opens by one of four doors, a rule over the box and the schema field it binds:

| Door     | Which boxes                                                                                                  | What the reader does                                                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Toggle   | A checkbox over a `boolean` or a matrix member, and every radio button                                       | Clicks, and that is the edit.                                                                                                                                                  |
| In place | A text box over `text`, a number, a `date`, or an array of one-line `text`; a dropdown over an `enum`        | Types or picks in the box, on the page, in the face and at the size the PDF will draw. A date is typed as the document writes one, `YYYY-MM-DD`. Emptying it clears the field. |
| Pop out  | A box whose field holds more than typed text says: `richtext`, a `datetime`, an array whose items span lines | Activates it, and `onPick` hands the field to the schema's own control, the editor's.                                                                                          |
| Closed   | A signature, a box the form leaves for whoever receives the PDF, and a box in a card the document lacks      | Nothing: it is out of the tab order, and its tooltip says why.                                                                                                                 |

Tab walks the boxes in reading order, a field's radio buttons being one stop that the arrow keys walk. Enter and Escape close a box and leave the focus on it, and Enter opens it again. Text the field does not take, such as `1,000` in a number, is not saved in any part: the field keeps what it held as the box opened, and the box stays marked and opens on that text again; Escape drops it. An open box with a `description` shows it under the field's name in a note along the foot of what the reader sees of the pane, over an on-screen keyboard; the note rests cut to two lines and opens to the rest by its **More** or `Mod-/` in the box, and a press on the note keeps the box open. A description that only repeats the field's name shows none. A box too small to read at the current zoom zooms the page while the focus is in Fill, and puts the reader's zoom back after; an open box stays over an on-screen keyboard.

`Mod-Z` on a resting box takes back Fill's newest write, and `Mod-Shift-Z` or `Mod-Y` puts it back: a box's typing from opening to closing is one step, a click on a checkbox another. In an open box they are the browser's own, over the text typed there. `undo()` and `redo()` are the same steps for a host's buttons, which a reader on a phone needs, and `onHistory` says after each change whether there is one to take. The steps are Fill's writes alone: what the editor or the host wrote is not among them.

```svelte
<script lang="ts">
	import { createWorkspace, Fill, VisualEditor } from '@quillmark/svelte';
	// engine, quill, doc and the workspace as in "A shell on the workspace", with
	// `preview: () => fill`.
	let editor = $state.raw<ReturnType<typeof VisualEditor>>();
	let fill = $state.raw<ReturnType<typeof Fill>>();
</script>

{#if now.session}
	<Fill
		bind:this={fill}
		{quill}
		{doc}
		session={now.session}
		onWrite={(field) => {
			editor?.refresh();
			editor?.applyExternal(field);
			ws.wrote();
		}}
		settle={ws.flush}
		{...ws.preview}
	/>
{/if}
<VisualEditor bind:this={editor} {doc} {quill} diagnostics={now.diagnostics} {...ws.editor} />
```

`<Fill>` carries the preview's verbs, all but `keepClear`, which its own note uses, so a workspace takes it as its preview, and its `refresh(change)` is also where Fill reads the compile's boxes. It writes the document through the typed writer, as the editor's controls do, and calls `onWrite` with the field at each write: the shell re-reads that field in the editor and tells the workspace. `settle` is how the page becomes current, a workspace's `flush`: a box that closes keeps its typed text over the page until it resolves, so the reader never sees the value they replaced. Without `settle`, Fill compiles the session itself, when a box's typing closes and at once for a toggle, and needs no workspace or editor: `<Fill {quill} {doc} {session} />` is a whole form filler, whose pop-out boxes are inert.

The faces a form's values are drawn in ship with the package as three WOFF2 files, which a bundler emits as assets; `faces` takes other URLs for a host that serves them itself. `strings` takes Fill's wording and `previewStrings` the preview's. `session`, `quill`, `doc` and `readOnly` are live, and every other prop binds once, as the preview's do.

`readOnly` takes the boxes off the page and leaves the preview, so a host mounts `<Fill>` alone for a form, a quill with no boxes and a document its reader may not write. Another document is taken in place, the reader's zoom and scroll standing: swap `doc`, and `quill` where it changes, in the same update as the session opened over them. An open box is dropped with what it wrote standing in the document it wrote, and Fill's undo starts again. `createFill(session, { quill, doc, preview, … })` is the same surface without Svelte, over a `PreviewController` whose `onLayers` calls its `lay`; call its `setSession` before the preview's.

## Visual editor

`<VisualEditor>` is a federated composition of many small editors over one document: each content leaf a ProseMirror prose surface, each scalar a form control, cards the editor's own. It commits directly to the `doc` handle.

```svelte
<script lang="ts">
	import { VisualEditor } from '@quillmark/svelte';
</script>

<VisualEditor
	{doc}
	{quill}
	onChange={(change) => {
		/* an edit LANDED; `change.source` is 'prose' | 'field' | 'structure' */
	}}
	onActiveLeafChange={(active) => {
		/* the active leaf: `active.field` (a DocPath), and `active.cardId` for its card */
	}}
	onCaretMove={(at) => {
		/* the caret moved to `at.field` (a DocPath) at `at.pos` (UTF-16) */
	}}
	onError={(err) => {
		/* a failure the editor recovered from; editing continues */
	}}
	diagnostics={external}
/>
```

Hand it a different `doc` and the editor **re-keys itself**: every leaf remounts against the new handle, and the id state, the commit-error map and the active address seed fresh. `quill` is not part of that key — the schema is re-read on every derive, so a quill swap re-projects on its own; swapping it _without_ the doc reports `rebind-ignored`.

### Driving it from outside

`bind:this` reaches the same verbs the card header calls, so a toolbar, command palette or shortcut needs no second path into the document. Every one reports through `onChange` exactly as the click does.

```svelte
<script lang="ts">
	let editor: ReturnType<typeof VisualEditor> | undefined = $state();
	let activeCard = $state<string | undefined>();
</script>

<VisualEditor
	bind:this={editor}
	{doc}
	{quill}
	onActiveLeafChange={(a) => (activeCard = a.cardId)}
/>

<button onclick={() => editor?.insertCard('indorsement')}>Add indorsement</button>
<button onclick={() => activeCard && editor?.moveCard(activeCard, -1)}>Move up</button>
<button onclick={() => editor?.focusField('main.subject')}>Jump to subject</button>
```

`insertCard` hands back the new card's `cardId`; `removeCard`, `moveCard` and `setKind` take one. `focusField` reaches any mounted field: a prose leaf takes its view's focus, a form control the same handoff a click on its label takes, and either way the group holding it is revealed first. `revealField` reveals, scrolls to and washes a field without focusing it, so a touch screen raises no keyboard. `washField` plays the same arrival wash over a field and nothing else, for a change the host wrote: focus, scroll and closed groups stay as they are, and a field in a closed group washes nothing. A card key or a path the surface does not hold is a no-op that reports `target-unknown` through `onError` at `dev` severity.

### Review

`review` is a list of what someone other than the reader, an assistant or a collaborator, proposes to change in the document. The editor draws each item where it is, in its own flow, and reports the reader's answers. The list is plain data, the host's to set: an item is drawn while it is on the list.

```svelte
<VisualEditor
	bind:this={editor}
	{doc}
	{quill}
	review={items}
	onReview={({ id, action }) => {
		/* heard for each answer; the editor draws it, and the list stays as it was set */
	}}
	onReviewFocus={(id) => {
		/* the current item, which the answer card and the review keys answer, or undefined */
	}}
	reviewInset={barHeight}
/>
```

An item names its place by the **blocks** of a rich text field or a body, by the ids `doc.blocks(addr)` reads, by a **field**'s path, or by a **card** it adds or takes out:

```ts
type ReviewItem =
	| {
			id: string;
			field: DocPath;
			card?: string;
			replace: string[];
			before?: string;
			after: string;
	  }
	| {
			id: string;
			field: DocPath;
			card?: string;
			insert: { after: string } | { before: string } | 'end';
			after: string;
	  }
	| { id: string; field: DocPath; card?: string; before?: unknown; after?: unknown }
	| { id: string; add: Card; after?: number; afterCard?: string }
	| { id: string; remove: number; card?: string };
```

- **A proposal in text** reads the blocks `replace` names as rewritten to `after`, Markdown: the words that would go are struck, the words that would come are tinted, and blocks it adds stand in flow where they would land. `''` proposes the blocks' removal. `insert` proposes new blocks after or before the block it names, or at the field's end; in a field holding one empty paragraph it proposes that paragraph's text. A paragraph takes one proposal that rewrites it and one that adds after it, the first of each, whole. A word the proposal keeps and formats anew is drawn as a word it changes. The proposal is an edit of `before`, the blocks as its writer read them, or without one of the paragraph as it stood when the item arrived: what the reader writes in the paragraph meanwhile and while it stands is theirs, neither struck nor lost when the proposal is taken. Where the reader's writing meets the proposal's own words, the answer card says **Changed since proposed** and `onReviewDrawn` names the item `outdated`; where it reaches past them, the proposal reads as the whole paragraph as it now stands giving way to the whole of `after`. A block `replace` names that is gone, or that `before` does not read as, makes the proposal outdated too; a block an undo puts back under a new id is still the block it named. A proposal that would write nothing, its paragraph already reading as proposed, draws nothing.
- **A proposal for a field** is drawn in its control as what Accept would write, and is outdated where the field no longer holds its `before`. A one-line or multi-line text field is drawn as a word diff in the field, the words that would go struck and the words that would come tinted in their own formatting; the diff is carried from `before`, as a paragraph's is, so what the reader types beside it is theirs and kept by Accept, and the proposal is outdated only where that typing meets its words. A number strikes its figures and tints the proposed ones. A choice, a date, a switch, or a record or list proposed whole shows in its control as the value that would come under the review tint, a cleared one as the default it would print or the empty control, and a field on its default drops its Default tag meanwhile. A commit on a choice, a date or a switch answers its proposal: the proposed value accepts it, any other value is written and dismisses it, and ⌘Z takes either back. Accept writes the whole value.
- **A proposal for a place inside a field** names it by its path, `main.contact.email` or `main.signature_block[2]`, and is drawn in the control of that place as a field's is: a record's cell, a list's row, ringed and struck where the member goes, or for a member past the last, a row after the list's last in the controls it would have, holding the proposed value under the review tint and taking no input. A choice with variants takes its discriminant at `main.distribution.value` and each cell of its world beside it, and a checklist each member at `main.checks.figures`, drawn on its tick, and each cell inside one. Where no control of its own is drawn, inside a closed row, it marks the nearest one. Accept writes the field's whole value with that place alone changed, down the lane an edit of the place takes. In a list, `after` absent takes the member out, and an index past the last appends one. A member's `before` finds it: where the member at the index no longer holds it, the nearest that does and that no other open proposal of the list has found, so taking one member out does not move the next proposal onto the wrong row. One whose `before` nothing holds is outdated. An item in a closed group marks the group's header, and stepping to it opens the group.
- **A proposed card** is drawn where it would stand: `add` as a preview of the card, its title, each field it fills by name and the start of its body, after the card at index `after` (before the first card without one), and `remove` as a ring round the card at that index, its values struck and _Proposed removal_ in its header. Accept writes it as the reader's own card operation, the added card under the `$id` it carries, and `onChange` reports it as a `structure` change; ⌘Z takes it back. Cards added after the same card stand in the list's order.

`proposalsBetween(quill, base, answer)`, from `@quillmark/svelte`, makes the list from an assistant's answer. `base` is the document as the assistant read it, a snapshot taken when it was asked, and `answer` a copy of it the assistant edited; neither is the live document, which the editor compares each item with as it draws, so what the reader typed meanwhile is theirs and a place both changed is `outdated`. It returns `{ items }`, with `before` filled in: one `replace` per block the answer rewrote or took out and one `insert` per run of blocks it added, an item per record cell and list member that changed elsewhere, at the paths of `base`, and an item per card it added, after the card of `base` it follows, and per card it took out. An item names its card one of two ways. `card` beside a `field`, `card` on a removal and `afterCard` on an added card name it by its `$id`, wherever it stands when the item is drawn, and `proposalsBetween` fills them in for every card of `base` that has one: the list holds over a live document whose cards were added, removed or moved since the snapshot. Without one, the path's index, `remove` and `after` name the card by index, read against the cards as they stood when the list was set, and a card added, removed or moved between the snapshot and then is not carried. Either way the editor keeps each item on its card through every card added, removed or moved while the list stands, by `applyCardOps`, by the reader or by an accepted card item. An item whose card is gone goes `undrawn` as `field`, a removal whose card is gone as `applied`, and a card added after one that is gone stands last.

```ts
const base = doc.clone(); // when the assistant is asked
const answer = base.clone(); // the assistant edits this copy
const { items } = proposalsBetween(quill, base, answer);
review = items;
```

Every item may carry a `note`, why its writer made it, which the answer card shows above its answers cut to one line, and a `group`, the kind of change it is, a name of the host's. `proposalsBetween`'s fourth argument takes `{ mint, label }`, where `label(item)` returns the `note` and `group` for each item it makes from what the host knows of the edit behind it, a block id or a field path it wrote; a function there is `mint` alone.

The editor makes every write an answer asks for:

| `action`  | What the reader did                     | What is written                                                                                    |
| --------- | --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `accept`  | Took a proposal.                        | Before the event, the proposal as it was drawn, as an edit of the reader's. `onChange` reports it. |
| `dismiss` | Turned a proposal down.                 | Nothing.                                                                                           |
| `reopen`  | Undid an accept or a dismissal with ⌘Z. | Before the event, what an accept wrote is taken back by its own undo. The item is open again.      |

Every answer to the current item moves on to the next open one, in the page's order and round from the end, without moving the caret or the focus, so a review is a run of answers. A review starts on its first item. The caret entering an item or a press on one makes it current at once; the pointer over one does not, and leaving an item keeps it current.

An answered item is drawn no more from the moment of the answer: a dismissed one wrote nothing, and an accepted one is plain text in the document, the reader's like any other. The editor keeps no record of what an accept replaced; a host that offers to take a whole answer back keeps its own snapshot of the document from before it.

⌘Z/Ctrl+Z from anywhere in the editor, or from the host's chrome outside a text box, takes back the answers given since the reader's last edit, newest first, one answer or one `answerReview` call at a time, and each comes back as `reopen`; past that edit a taken proposal is still undone in its own text field, with its `reopen`, and a field's value, a card and a dismissal are final. No answer raises a toast; a host's `answerReview` batch is taken back whole.

The host sets the list once and clears it once. It sets it when an answer arrives, and clears it when the reader keeps the result or asks again, or the document closes; between the two it does not touch the list. The editor draws every answer while the list holds the item: an answered item goes, and an item reopened by ⌘Z is drawn open again. A field's proposal the schema refuses stays, unanswered, and the field says why as it does for any refused value.

`onReviewDrawn` reports what the editor draws of the list, on each change once the leaves have drawn: `open`, the items drawn in document order, each still waiting for an answer, so a host's bar shows Keep once it is empty; `outdated`, the open proposals the reader's own writing meets; and `undrawn`, every listed item it does not draw, each with why: `block` (no block it names stands in its field, or no leaf of the field is mounted), `field` (the path names no field the editor holds, or a place inside one its schema does not declare), `parse` (`after` is not Markdown the leaf reads), `taken` (an earlier item has the paragraph or the field) or `applied` (the text already reads as proposed). A host's count and its next and previous read `open`, so they agree with the page.

The verbs complete it. `answerReview(ids | 'all' | { group }, 'accept' | 'dismiss')` answers items as the answer card would, in document order, and returns the ids answered: `onReview` hears each, an item that cannot be answered stands, `'all'` or `{ group }` with `'accept'` leaves every outdated item open, and neither the focus nor the caret moves; answering the current item moves on as the card does. `stepReview(1 | -1)` brings the next or previous drawn item to the reader, round from either end, with the caret in it or the focus in its field (`{ focus: false }` only lights it, and `{ group }` passes over every item of another group), and resolves its id; it scrolls the item's own scroller only as far as it must to show it, so an editor in a pane that scrolls on its own steps within that pane. `revealReview(id)` brings one item to the reader: it opens the group holding the item, scrolls it to the middle of the pane and lights it, and resolves `false` for an item the editor does not draw; `{ focus: true }` also puts the caret in it.

While items are open, a preview shows the page as it would read with every open proposal taken, compiled from a copy and never from the document: `projectReview(copy)` writes each one into a clone the host hands in, as its Accept would, and returns `{ ids, toProjection, toLive }`, the proposals written and the map between the document's places and the copy's. The host compiles the copy for its preview alone and frees it, falls back to the document where the copy does not compile, compiles again on each `onReviewDrawn` whose `open` changed, and routes both bridge hops through the map, a pick on a card or paragraph only the copy holds naming the item that adds it for `revealReview`. Everything that saves, shares or prints reads the document. [The workspace](#a-shell-on-the-workspace) does all of this for a shell built on it.

The **answer card** floats on the current item, below the paragraph or block it stands in, beside that paragraph's last line where the line ends short of it, centred on the line of a one-line field so it stands inside the field rather than over the next field's label, or above it where there is no room, so it covers none of the item's own paragraph, with **Dismiss** and **Accept** and their keys, and the item's `note` above them on one line. It scrolls with the item and is clipped at the pane's edge as the text is. It keeps clear of `reviewInset`, the px the host's chrome takes at the foot of the pane, while the item shows, steps aside while the reader types, and never takes the focus: a press on it leaves the focus where it was, and Alt+F10 puts the keyboard on it, Escape handing the focus back. Under a finger, or on a screen with no hover, it drops the key hints and its buttons are tap-sized.

While a review is open, `REVIEW_KEYS` answer the current item from anywhere on the page but another editor or a text box outside this one: ⌘/Ctrl+Enter accepts it, ⌘/Ctrl+⌥/Alt+Backspace dismisses it, and ⌘/Ctrl+⌥/Alt+↓ and ↑ step to the next and previous item, moving the caret along when pressed in the editor. The two answer keys are the card's, so they answer an item the card stands on in view: with the item scrolled out of the pane, or the card aside while the reader types, the first press brings it back and the next answers it. No leaf binds a review key: ⌘/Ctrl+Enter is the review's alone, and Alt+Enter ticks a task item, takes a sibling from a list element of several lines and leaves a code block. A proposal that only adds blocks is current from anywhere in the paragraph it adds after; where a proposal also rewrites that paragraph, the caret names the rewrite, and `revealReview(id, { focus: true })` puts it in the one asked for. Every word the review draws is a `strings` key, and its one hue is `--qm-review` ([THEMING.md](THEMING.md)).

### Writing a paper

A body holds what a paper is made of, and no control asks for a label.

- **`/` inserts**: headings, lists, a quote, a code block, a table, a display equation and a footnote, a picture where the host passes `attachments`, and a reference, which opens the `@` menu, where the main card declares a `bibliography` field or the body holds something to refer to.
- **`@` points**: at an entry of the bibliography, or at a figure, table, listing, display equation or numbered heading of the same body. Picking one writes the reference, and gives its target a label where it had none.
- **A reference reads as what it names**: `[Vaswani et al., 2017]`, `Table: BLEU scores`. The number it prints is the quill's, so the editor shows none. Selected, a citation offers its page and whether the sentence names its authors, and a cross-reference its number alone; one of several works, or with words before it, shows its markdown. A one-line field and a list row draw a citation this way too.
- **A caption makes a figure.** A table, a code block or a picture with the caret in it shows **Add a caption** under it, and `: ` typed on the line below does the same. A figure with the caret in it shows where it stands on the page and, with several parts, how they are laid out; one holding a picture has a button that adds another. One laid out several across stands so in the editor, where the leaf is wide enough.
- **`$x$`, `$$x$$`, `[@key, p. 7]` and `@key`** become what they spell as they are typed or pasted, and Backspace right after gives the characters back.

What a reference resolves to is the engine's word, so pass each compile's warnings as `diagnostics` ([Recompiling](#recompiling)): a reference that names nothing is underlined where it stands, and a warning about the bibliography draws under its field. No other warning draws.

### Wording

The package ships English and a seam to replace it. `strings` is keyed and **partial**: set what you have translations for, and the rest stay the package's. Several keys are **accessible names** rather than decoration (the card controls, the add trigger), so an untranslated surface reads the wrong language to a screen reader. A string is words alone: a glyph drawn beside it, the `+` on every add control, is the control's own. A control's name is the name alone: where it has a shortcut the editor prints the keys beside the name in the control's tooltip and states them as `aria-keyshortcuts`, both read off the binding, so a translation carries no chord. `<Preview>` takes its own `strings`: the states it shows when there is nothing to paint, the zoom pill's action, and what a screen reader hears: the names of the pane and each page, and the pages standing again after a state it was told of.

```svelte
<VisualEditor
	{doc}
	{quill}
	strings={{
		cardDelete: 'Supprimer la carte',
		addCard: 'Ajouter une carte'
	}}
	formatDiagnostic={(d) =>
		d.code === 'validation::type_mismatch' ? `${d.path} : type incorrect` : undefined}
/>
```

`formatDiagnostic` gets the whole `Diagnostic` and returns `undefined` to take its own message. Validation and edit diagnostics re-word from `code`, `path` and `args`; parse errors and render warnings carry their detail inside English text and stand as they are ([INVARIANTS.md](prose/INVARIANTS.md#diagnostics)). A screen reader hears the errors the page draws from one hidden status region, once they have changed and held still, in the words of `diagAnnounced`, which is handed each error's field label and text.

### Fonts

A run of text can be set in a font family the **host** supplies, spelled `<qm-span family="…">` in markdown. Build the engine with the font files (`.ttf`, `.otf`, `.ttc`, `.otc`) and hand the editor the faces it lists: the format popover then offers each family, and the editor registers the faces with the page so a run draws in the face the preview sets it in.

```ts
const carlito = new Uint8Array(await (await fetch('/fonts/Carlito-Regular.ttf')).arrayBuffer());
const engine = new Engine({ fonts: [carlito] });
```

```svelte
<script lang="ts">
	let fonts = $state<FontFace[]>([]);
	engine.fontFaces(quill).then((faces) => (fonts = faces));
</script>

<VisualEditor {doc} {quill} {fonts} />
```

[`@quillmark/fonts`](../fonts) is the library every Quillmark client builds its engine over, so a family a document names sets the same way in each; a host's own files go after it. `fontFaces` loads the render build, as `open` does, so mount the editor first and let the faces arrive behind it. A family the document already sets edits with no library at all, and the picker offers it so it can be cleared.

### Recompiling

`createWorkspace` is the packaged form of what follows ([A shell on the workspace](#a-shell-on-the-workspace)). `onChange` is the signal to recompile, and it covers **all three lanes**: a prose keystroke, a scalar write, a card operation. `onCaretMove` is a _selection_ signal, not a change signal: it fires on a bare arrow key, so a recompile hung off it recompiles on every one.

```ts
let timer: ReturnType<typeof setTimeout> | undefined;

onChange: (change) => {
	// a structure op happens once per gesture, so it applies at once;
	// prose and field edits arrive per keystroke, so they debounce.
	if (change.source === 'structure') recompileNow();
	else {
		clearTimeout(timer);
		timer = setTimeout(recompileNow, 120);
	}
};

function recompileNow() {
	timer = undefined;
	const change = session.update(doc);
	preview.refresh(change);
	source.refresh();
	diagnostics = [...session.warnings]; // → the editor's `diagnostics` prop
}
```

`session.warnings` is a **getter on a handle Svelte does not track**: pull it per apply, or the editor shows the previous compile's errors.

The surfaces ship no scheduler: the schedule is host policy, and [the workspace](#a-shell-on-the-workspace) is one such policy, packaged. A host wiring the surfaces itself keeps three obligations: an edit of your own (an import, an undo, a direct `doc` write) recompiles by the same calls, since nothing polls the document; a compile re-reads the diagnostics; and teardown clears the timer **before** freeing the handles.

## The caret bridge

`createWorkspace` wires both directions as `ws.editor` and `ws.preview`, through the review projection's map while one is shown ([A shell on the workspace](#a-shell-on-the-workspace), [Review](#review)). The bridge lives at the **consumer** layer and is opt-in; the editor is unaware of the preview, the preview unaware of the editor. With no review projection shown, both hops are pass-throughs: the two surfaces already speak one address grammar, the canonical `DocPath`.

```ts
// preview → editor: a click resolved to an address lands in the field it names.
onPick: (at) => visualEditor.setCaret(at);

// editor → preview: a caret move scrolls the preview to follow it,
// and a focus into a leaf with no caret to report ends the follow.
onCaretMove: preview.focusPosition;
onActiveLeafChange: (active) => {
	preview.endFollow();
	preview.markField(active.field);
};
onFocusLeave: () => preview.markField(undefined);
```

Both editor→preview hops or neither. A control reports its focus and no caret — there is no offset a date field could name — so without the second the preview keeps following the leaf the focus left, and every recompile pulls the pane back to it. A prose leaf restarts the follow with its next caret. A host that reads the active leaf for its own chrome calls `endFollow` from its handler.

`markField` is the link at rest: a faint accent tint over the active field's value, standing while the field has the focus and re-placed at every recompile. It marks whatever this compile places at the address and nothing where it places none. With `onPick` given, the preview answers a mouse resting on the page with a pointer cursor and a tint over the field a click there would land in; a pointer crossing the page draws nothing.

A pick carries a caret where the compile tracks the content under the point, and the field alone where it tracks only the placement — a scalar the plate prints without tracking. `setCaret` takes both: an absent `pos` reveals and focuses the field, which is the whole of what a click on plate-placed ink can mean. The address may name an array element (`main.keywords[0]`), which lands on that row.

A consumer holding an `Addr` of its own maps it with the Document's `pathFor`. The playground's split-pane route takes both directions from the workspace, through a review projection and under a collaboration room; its `/surfaces` route mounts the surfaces on their own verbs, with no workspace under them.

## Errors

Every surface takes `onError`. It reports failures the surface **recovered from**: a commit the boundary refused, a card operation that threw, a page paint that failed, a serialize that threw. None of them stop editing. Wire nothing and each lands in the console.

```ts
onError: (err) => {
	// err.code: 'commit-refused' | 'paint-failed' | … (see EditorErrorCode)
	// err.severity: 'error' (runtime) | 'dev' (a contract violation)
	// err.cause: whatever was thrown, unwrapped
	if (err.severity === 'error') telemetry.capture(err);
};
```

This is not the diagnostics channel. A `Diagnostic` is about the **document** and draws on the field it belongs to; an `EditorError` is about the **surface** and draws nowhere. A refused scalar commit produces both.

## Canonical markdown

`doc.toMarkdown()` returns the document's canonical Quillmark markdown, which re-parses to an equal `Document`. A read-only mirror is that call in a `<pre>`, re-run after each edit lands, so it needs no surface from this package:

```ts
el.textContent = doc.toMarkdown();
```

## Customizing

What you can change about quillmark's editor and preview without forking either, and what is closed on purpose. How the surfaces look, from the ten `--qm-*` dials to the opt-in preset, is [`THEMING.md`](THEMING.md); this section says which depth a change belongs to and where each depth stops.

### The two depths

Start at the shallowest one that holds your change.

|                                 | You write                          | You can change                                                          |
| ------------------------------- | ---------------------------------- | ----------------------------------------------------------------------- |
| **Theme and word the surfaces** | props and CSS in your own page     | how `<VisualEditor>` and `<Preview>` look and what they say             |
| **Write your own shell**        | a Svelte file on `createWorkspace` | what the page does: its actions, its storage, where documents come from |

#### Theme and word the surfaces

In a page of your own you mount `<VisualEditor>` and `<Preview>` yourself and reach everything below.

| Handle                                  | What it changes                                                                                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the ten `--qm-*` dials                  | colour, type, corner and spacing across both surfaces ([THEMING §"The dials"](THEMING.md#the-dials))                                                                        |
| `color-scheme`                          | light or dark, read off your page or set on one mount with `style` ([THEMING §"The surface follows your colour scheme"](THEMING.md#the-surface-follows-your-colour-scheme)) |
| `.qm-editor`, `.qm-preview`, `.qm-pane` | placing and sizing each surface from your own stylesheet; `class` and `style` props land on the same root                                                                   |
| `[data-qm-card="<kind>"]`               | the cards of one kind, `main` for the main card ([THEMING §"What a stylesheet may aim at"](THEMING.md#what-a-stylesheet-may-aim-at))                                        |
| `strings`, on each surface              | every word it says, keyed and partial, the value-inserting ones included ([§Wording](#wording))                                                                             |
| `formatDiagnostic`                      | the text of a validation or edit diagnostic under its field                                                                                                                 |
| `enumOptionAllowed`, `enumDisallowed`   | which options of an enum a deployment offers, and whether a refused one is hidden or greyed                                                                                 |
| `fonts`, `fontLabels`                   | the font families the format popover offers, and the names it shows them by ([§Fonts](#fonts))                                                                              |
| the quill's `ui` hints                  | layout from the schema: `ui.compact` to share a row, `ui.layout: table` for an array, `ui.blank_title` for an enum's blank                                                  |
| `review`                                | another writer's proposals, drawn where each sits and answered on the page ([§Review](#review))                                                                             |

#### Write your own shell

Any change of behaviour, rather than of look or wording, is a shell of your own: a submit button, saving to your server, sign-in, a document opened prefilled. `createWorkspace` is the glue between the two surfaces packaged, so the shell is a short file of your wiring that takes each npm release as it comes rather than a copy of ours that drifts ([§"A shell on the workspace"](#a-shell-on-the-workspace)).

The shell holds the `Document`, so where it comes from and where it goes is yours: parse it from markdown your server sends, seed it from the quill, write it back on every `onChange` or on a press. Storage, choosing the quill, switching documents, the review list and collaboration are the shell's.

### What is closed, and why

Closed means no prop or promised class reaches it. Each is closed for the reason beside it.

| Closed                                                  | Why                                                                                                                                                                                                                                                         |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the DOM and classes inside a surface                    | a class contract over the interior would freeze the DOM the surfaces are free to re-cut; the dials and the root classes already reach what a restyle wants                                                                                                  |
| the control drawn for each field type                   | per-control render slots are declined: they would hand reconciliation to your code                                                                                                                                                                          |
| what the `/` and `@` menus and the format popover offer | `/` offers the constructs the caret can make, each asked whether it would fire there, `@` what the document holds to refer to, and a pointer door to either is declined; the format popover's buttons are fixed and the fonts it offers are yours (`fonts`) |
| the icons                                               | a closed set drawn against one frame, so no glyph strokes differently from its neighbours; a glyph takes its control's colour, which the dials reach                                                                                                        |
| keyboard shortcuts                                      | each binding and the shortcut list are read off one table, so a list and a key cannot drift; `editorShortcuts()` and `REVIEW_KEYS` read them, and nothing rebinds them                                                                                      |
| the undo model                                          | undo is per prose field and per list, never one stack for the document, and a removed card has its own step back                                                                                                                                            |
| where pictures are kept                                 | the editor keeps no bytes: a host's `attachments` store keeps each picture under a key it mints, and image authoring is off without one                                                                                                                     |
| touch-first editing                                     | declined: touch is not a target, and neither is an accessory bar                                                                                                                                                                                            |

The reasons are recorded with the designs they rejected in [this package's INVARIANTS](prose/INVARIANTS.md). Each package's exported names are held against a committed snapshot, `api.json`, which `check:api` compares on every build of this repository, so nothing becomes open or closed by an export appearing, vanishing or moving between entries without a reviewed diff.

### When something you need is missing

A dial appears when a real consumer needs one, and every dial is one more thing a reader has to hold. So before forking, [open an issue](https://github.com/birdorbs/quillmark/issues) describing what you are building and what stopped you: the need, not the patch.

Meanwhile the supported escape route is a custom shell on the published packages, not a fork: a shell takes each release as an npm update, where a fork takes one only by a merge.

## Development

This package is one workspace of [`quillmark-js`](../..); the gates are the root's, and the rules a change must keep live in [`prose/INVARIANTS.md`](prose/INVARIANTS.md).

```sh
npm run build -w packages/svelte   # svelte-package → dist/
npm run test  -w packages/svelte   # Vitest
npm run check -w packages/svelte   # svelte-check
npm run dev                        # the playground, from the root
```

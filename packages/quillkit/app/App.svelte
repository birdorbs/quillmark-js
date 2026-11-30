<!--
  The app, whole: one form to fill in, beside the page it prints, and the file it leaves as
  (INVARIANTS §"The app"). Drawn for the person filling the form in rather than for its author, so nothing
  on it names a quill, a ref, a file or a line.

  One document at a time, under the two surfaces and the workspace that joins them, as studio
  draws them (INVARIANTS §"A client, and what serves it"); what is the app's own is the save to
  this browser after each settled burst, and the form shown on a phone when the page is clicked.

  The editor stands on the core wasm alone, so the form is up while the render wasm and the
  font suite are still arriving; the session, and with it the page, follows when they land.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type {
		Artifact,
		CoreSurface,
		Diagnostic,
		Document,
		Engine,
		FontFace,
		OutputFormat,
		Quill
	} from '@quillmark/wasm';
	import type { Quiver } from '@quillmark/quiver';
	import {
		beginPrint,
		createWorkspace,
		init,
		Preview,
		saveFile,
		VisualEditor
	} from '@quillmark/svelte';
	import type { EditorChange, Landing, Workspace, WorkspaceState } from '@quillmark/svelte';
	import { engineOverSuite, facesFor, fontLabels } from '../client/engine';
	import { openQuiver } from '../client/quiver';
	import Choose from './Choose.svelte';
	import Drawer from './Drawer.svelte';
	import Update from './Update.svelte';
	import { CANT_LOAD } from './config';
	import { land } from './document';
	import {
		fileName,
		latestFor,
		newId,
		standing,
		titleOf,
		type AppConfig,
		type AppQuill,
		type DocRecord,
		type Standing
	} from './records';
	import { openStore, keep, type Store } from './store';

	interface Props {
		app: AppConfig;
	}

	let { app }: Props = $props();

	/** One save per settled burst, which a reader closing the tab mid-burst still gets. */
	const SAVE_MS = 400;
	/** The wasm compiled into this bundle, which is the release the footer names. */
	const QUILLMARK = __CARRIED__['@quillmark/wasm'];
	const CANT_RENDER = "This form can't render right now.";
	const CANT_OPEN = "This document can't open right now.";
	const GONE = 'This document was made with a form this app no longer has.';
	const FIX_FIELDS = 'Some answers need fixing before the page can update.';
	const CANT_PRINT = 'This browser blocked printing. Download the PDF and print that.';

	/** The document on screen and what it was opened on. */
	interface Open {
		id: string;
		ref: string;
		/** The title the quill gives a document nobody has answered. */
		label: string;
		quill: Quill;
		doc: Document;
		standing: Standing;
		/** Whether this browser holds it yet: a fresh document is kept from its first edit. */
		kept: boolean;
		ws: Workspace;
	}

	// Held, not tracked: nothing in the markup reads them.
	let core: CoreSurface | undefined;
	let quiver: Quiver | undefined;
	/** Built over the suite at boot; the first open awaits it. */
	let engine: Promise<Engine> | undefined;
	let store: Store | undefined;

	let booted = $state.raw(false);
	let failed = $state.raw<string | undefined>();
	let open = $state.raw<Open | undefined>();
	/** The workspace's state over the document on screen. */
	let live = $state.raw<WorkspaceState | undefined>();
	/** The faces the suite offers the form's font picker, once a session has loaded them. */
	let fonts = $state.raw<FontFace[]>([]);
	/** A document that would not open, kept as its record. */
	let unopenable = $state.raw<DocRecord | undefined>();
	/** Whether that is because the pack no longer holds its pin. */
	let gone = $state.raw(false);
	/** Whether the landing is up: several quills, and no document chosen. */
	let choosing = $state.raw(false);
	let keeps = $state.raw(false);

	/** What landing the document stranded, until its first edit. */
	let stranded = $state.raw<Diagnostic[]>([]);
	/** Why the last download or print did not happen. */
	let refusal = $state.raw<string | undefined>();
	let downloading = $state.raw(false);
	/** Whether the quill on screen writes Word, which an acroform quill does not. */
	const words = $derived(live?.session !== undefined && live.formats.includes('docx'));

	let drawer = $state.raw<DocRecord[] | undefined | false>(false);
	let asking = $state.raw(false);

	/** Which of the split's tracks shows under the preset's threshold: the form or the page. */
	let shown = $state.raw<1 | 2>(1);

	let editorRef: { setCaret(at: Landing): Promise<void> } | undefined = $state.raw();
	let previewRef: ReturnType<typeof Preview> | undefined = $state.raw();

	/** What the strip over the page says, where the page does not answer the form. */
	const strip = $derived.by(() => {
		if (!open || !live) return undefined;
		if (live.refused.length) return live.refused.some((d) => d.path) ? FIX_FIELDS : CANT_RENDER;
		if (live.status === 'paint-failed') return CANT_RENDER;
		if (!live.session) return 'Loading the page…';
		return undefined;
	});

	// ── Opening ─────────────────────────────────────────────────────────────────
	/** The open in progress: an open loads a quill and a backend, which is long enough for a
	 *  second press to land inside one, and the loser drops what it built. */
	let turn = 0;

	/** Take down what is mounted, the surfaces first. */
	async function unmount(): Promise<void> {
		flushSave();
		const was = open;
		open = undefined;
		live = undefined;
		unopenable = undefined;
		stranded = [];
		refusal = undefined;
		await was?.ws.dispose(tick);
		was?.doc.free();
	}

	/** Mount `next`, its session opening behind it. */
	function mount(next: Omit<Open, 'standing' | 'ws'>, landed: Diagnostic[]): void {
		stranded = landed;
		choosing = false;
		shown = 1;
		const ws = createWorkspace({
			engine: engine!,
			quill: next.quill,
			doc: next.doc,
			editor: () => editorRef,
			preview: () => previewRef,
			diagnostics: () => stranded,
			onState: (state) => {
				if (open?.ws !== ws) return;
				if (state.session && !live?.session) loadFaces(open);
				live = state;
			}
		});
		open = { ...next, standing: standing(next.ref, app, quiver!), ws };
		live = ws.state;
	}

	function loadFaces(at: Open): void {
		void engine!
			.then((ready) => facesFor(ready, at.quill))
			.then((faces) => {
				if (open === at) fonts = faces;
			});
	}

	/** What a reader is told when the app itself will not come up. What went wrong is the
	 *  console's: a reader can act on neither a URL nor a stack. */
	function fail(err: unknown): void {
		console.error(err);
		failed = CANT_LOAD;
	}

	/** A document that would not open, shown as its record, which still downloads. */
	function standAsRecord(record: DocRecord): void {
		unopenable = record;
		gone = standing(record.quill, app, quiver!) === 'missing';
		choosing = false;
	}

	const labelOf = (ref: string): string =>
		app.quills.find((q) => q.ref === ref)?.title ?? latestFor(ref, app)?.title ?? app.title;

	/** A blank document on `pin`. Kept from its first edit, so a visit that fills nothing in
	 *  leaves nothing behind. */
	async function begin(pin: AppQuill): Promise<void> {
		const mine = ++turn;
		await unmount();
		void store?.setOpened(undefined);
		try {
			const quill = await quiver!.getQuill(pin.ref);
			if (mine !== turn) return;
			const doc = quill.seedDocument();
			mount({ id: newId(), ref: pin.ref, label: pin.title, quill, doc, kept: false }, []);
		} catch (err) {
			if (mine === turn) fail(err);
		}
	}

	/** A kept document, on the pin it was made on. One that will not open stands as its
	 *  record, with its markdown and the latest form offered. */
	async function resume(record: DocRecord): Promise<void> {
		const mine = ++turn;
		await unmount();
		void store?.setOpened(record.id);
		if (standing(record.quill, app, quiver!) === 'missing') return standAsRecord(record);
		try {
			const quill = await quiver!.getQuill(record.quill);
			if (mine !== turn) return;
			const { doc, stranded: landed } = land(core!, quill, record.quill, record.markdown);
			mount(
				{ id: record.id, ref: record.quill, label: labelOf(record.quill), quill, doc, kept: true },
				landed
			);
		} catch (err) {
			if (mine === turn) {
				console.error(err);
				standAsRecord(record);
			}
		}
	}

	/** Back to the start: the one quill's blank form, or the landing over several. */
	async function fresh(): Promise<void> {
		if (app.quills.length === 1) return begin(app.quills[0]!);
		++turn;
		await unmount();
		void store?.setOpened(undefined);
		choosing = true;
	}

	// ── Saving ──────────────────────────────────────────────────────────────────
	let saveTimer: ReturnType<typeof setTimeout> | undefined;

	function recordOf(at: Pick<Open, 'id' | 'ref' | 'label' | 'quill' | 'doc'>): DocRecord {
		return {
			id: at.id,
			title: titleOf(at.doc.main, at.quill.schema.main.fields, at.label),
			quill: at.ref,
			edited: Date.now(),
			markdown: at.doc.toMarkdown()
		};
	}

	function scheduleSave(): void {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(flushSave, SAVE_MS);
	}

	/** Write the document in hand to this browser now, where an edit is waiting to be. */
	function flushSave(): void {
		if (saveTimer === undefined) return;
		clearTimeout(saveTimer);
		saveTimer = undefined;
		const at = open;
		if (!at || !store) return;
		const record = recordOf(at);
		at.kept = true;
		void keep(store, record, () => open?.id === record.id);
	}

	// ── The surfaces ────────────────────────────────────────────────────────────
	function handleChange(change: EditorChange): void {
		if (stranded.length) stranded = [];
		refusal = undefined;
		scheduleSave();
		open?.ws.editor.onChange(change);
	}

	function handlePick(at: Landing): void {
		shown = 1;
		open?.ws.preview.onPick(at);
	}

	// ── The file ────────────────────────────────────────────────────────────────
	/**
	 * The document as a file in `format`, the PDF of which both the download and the print
	 * hand out: the document in hand, and a document that does not render is refused rather
	 * than written from the last good page.
	 */
	async function fileOf(at: Open, format: OutputFormat): Promise<Artifact | undefined> {
		const file = await at.ws.render(format);
		if (open !== at) return undefined;
		refusal = file ? undefined : at.ws.state.refused.some((d) => d.path) ? FIX_FIELDS : CANT_RENDER;
		return file;
	}

	async function download(format: 'pdf' | 'docx'): Promise<void> {
		const at = open;
		if (!at || downloading) return;
		downloading = true;
		try {
			const file = await fileOf(at, format);
			if (file) saveFile(file.bytes, fileName(recordOf(at).title, format), file.mimeType);
		} catch {
			refusal = CANT_RENDER;
		} finally {
			downloading = false;
		}
	}

	async function print(): Promise<void> {
		const at = open;
		if (!at || downloading) return;
		downloading = true;
		const printing = beginPrint();
		try {
			const pdf = await fileOf(at, 'pdf');
			if (!pdf) printing.cancel();
			else if (!printing.print(pdf.bytes)) refusal = CANT_PRINT;
		} catch {
			printing.cancel();
			refusal = CANT_RENDER;
		} finally {
			downloading = false;
		}
	}

	function downloadMarkdown(record: DocRecord): void {
		saveFile(record.markdown, fileName(record.title || 'document', 'md'), 'text/markdown');
	}

	/** The document on screen as a record, whether or not this browser keeps it yet. */
	const current = (): DocRecord | undefined => (open ? recordOf(open) : unopenable);

	// ── Retired pins ────────────────────────────────────────────────────────────
	/** Move the document on screen onto the latest form, in place: same record, the latest
	 *  pin, what the move stranded named on its fields. The dialog that calls this offered
	 *  the markdown first, and a move that does not land leaves the record on its own pin. */
	async function update(): Promise<void> {
		asking = false;
		const record = current();
		const latest = record && latestFor(record.quill, app);
		if (!record || !latest) return;
		const mine = ++turn;
		await unmount();
		try {
			const quill = await quiver!.getQuill(latest.ref);
			if (mine !== turn) return;
			const { doc, stranded: landed } = land(core!, quill, latest.ref, record.markdown);
			const next = { id: record.id, ref: latest.ref, label: latest.title, quill, doc, kept: true };
			void store?.put(recordOf(next));
			void store?.setOpened(record.id);
			mount(next, landed);
		} catch (err) {
			if (mine === turn) {
				console.error(err);
				standAsRecord(record);
			}
		}
	}

	// ── The drawer ──────────────────────────────────────────────────────────────
	async function showDrawer(): Promise<void> {
		flushSave();
		drawer = undefined;
		drawer = (await store?.list()) ?? [];
	}

	async function remove(record: DocRecord): Promise<void> {
		if (!confirm(`Delete "${record.title || 'Untitled'}" from this browser?`)) return;
		await store?.remove(record.id);
		if (open?.id === record.id || unopenable?.id === record.id) {
			clearTimeout(saveTimer);
			saveTimer = undefined;
			await fresh();
		}
		drawer = (await store?.list()) ?? [];
	}

	async function clearAll(): Promise<void> {
		if (!confirm('Delete every document this browser keeps for this app?')) return;
		clearTimeout(saveTimer);
		saveTimer = undefined;
		await store?.clear();
		drawer = [];
		if (open?.kept || unopenable) await fresh();
	}

	onMount(() => {
		let cancelled = false;
		(async () => {
			engine = engineOverSuite();
			// Awaited by the first open, which says what refused it; held here so a suite
			// that fails before then is not reported as unhandled.
			engine.catch(() => {});
			try {
				[core, quiver, store] = await Promise.all([
					init(),
					openQuiver(),
					openStore(new URL('.', document.baseURI).href)
				]);
				keeps = store !== undefined;
				if (cancelled) return;
				const id = await store?.opened();
				const record = id === undefined ? undefined : await store?.get(id);
				booted = true;
				if (record) await resume(record);
				else await fresh();
			} catch (err) {
				if (!cancelled) fail(err);
			}
		})();
		return () => {
			cancelled = true;
			flushSave();
			const at = open;
			open = undefined;
			if (at) void at.ws.dispose().then(() => at.doc.free());
		};
	});
</script>

<svelte:window onpagehide={flushSave} />
<svelte:document
	onvisibilitychange={() => {
		if (document.visibilityState === 'hidden') flushSave();
	}}
/>

<div class="qm-workspace">
	<header class="qm-bar qm-app-header head">
		<span class="name">
			{#if app.icon}
				<img class="icon" src={app.icon} alt="" />
			{/if}
			<h1 class="qm-app-title">{app.title}</h1>
		</span>
		{#if booted}
			<button class="qm-control" type="button" data-testid="documents" onclick={showDrawer}
				>My documents</button
			>
		{/if}
		{#if open}
			<button
				class="qm-control"
				type="button"
				data-testid="print"
				disabled={downloading}
				onclick={print}>Print</button
			>
			{#if words}
				<button
					class="qm-control"
					type="button"
					data-testid="download-word"
					disabled={downloading}
					onclick={() => download('docx')}>Download Word</button
				>
			{/if}
			<button
				class="qm-app-primary"
				type="button"
				data-testid="download"
				disabled={downloading}
				onclick={() => download('pdf')}>{downloading ? 'Preparing…' : 'Download PDF'}</button
			>
		{/if}
	</header>

	<main class="body">
		{#if failed}
			<p class="qm-status qm-status-error vacant" role="alert">{failed}</p>
		{:else if !booted}
			<p class="qm-status vacant" data-testid="booting">Loading…</p>
		{:else if choosing}
			<Choose description={app.description} quills={app.quills} onPick={begin} />
		{:else if unopenable}
			{@const latest = latestFor(unopenable.quill, app)}
			<div class="vacant" data-testid="unopenable">
				<p>{gone ? GONE : CANT_OPEN}</p>
				<div class="qm-bar">
					<button class="qm-control" type="button" onclick={() => downloadMarkdown(unopenable!)}
						>Download .md</button
					>
					{#if latest && latest.ref !== unopenable.quill}
						<button class="qm-app-primary" type="button" onclick={() => (asking = true)}
							>Update to the latest form</button
						>
					{/if}
				</div>
			</div>
		{:else if open}
			{#if open.standing === 'retired'}
				<div class="qm-bar retired" data-testid="retired" role="status">
					<span>This document uses an earlier version of this form.</span>
					{#if latestFor(open.ref, app)}
						<button class="qm-control" type="button" onclick={() => (asking = true)}
							>Update to the latest form</button
						>
					{/if}
				</div>
			{/if}
			{#if refusal}
				<p class="qm-status qm-status-error refusal" data-testid="refusal" role="alert">
					{refusal}
				</p>
			{/if}
			<div class="qm-switch switch" role="group" aria-label="Visible pane">
				<button
					class="qm-control"
					type="button"
					aria-pressed={shown === 1}
					onclick={() => (shown = 1)}>Form</button
				>
				<button
					class="qm-control"
					type="button"
					aria-pressed={shown === 2}
					onclick={() => (shown = 2)}>Page</button
				>
			</div>
			<div class="qm-split panes" data-qm-show={shown}>
				<section class="pane" aria-label="Form">
					<VisualEditor
						class="qm-pane"
						bind:this={editorRef}
						doc={open.doc}
						quill={open.quill}
						diagnostics={live?.diagnostics ?? []}
						onActiveLeafChange={open.ws.editor.onActiveLeafChange}
						onCaretMove={open.ws.editor.onCaretMove}
						onChange={handleChange}
						{fonts}
						{fontLabels}
					/>
				</section>
				<section class="pane paint" aria-label="Page">
					{#if strip}
						<p class="stalled" data-testid="stalled" role="status">{strip}</p>
					{/if}
					{#if live?.session}
						<Preview
							bind:this={previewRef}
							session={live.session}
							onPick={handlePick}
							onError={open.ws.preview.onError}
						/>
					{/if}
				</section>
			</div>
		{/if}
	</main>

	<footer class="qm-bar qm-app-footer">
		<span
			>Built with <a href="https://github.com/birdorbs/quillmark" rel="noreferrer"
				>Quillmark v{QUILLMARK}</a
			></span
		>
	</footer>
</div>

{#if drawer !== false}
	<Drawer
		records={drawer}
		{keeps}
		current={open?.kept ? open.id : unopenable?.id}
		onOpen={(record) => {
			drawer = false;
			void resume(record);
		}}
		onDownload={downloadMarkdown}
		onDelete={remove}
		onNew={() => {
			drawer = false;
			void fresh();
		}}
		onClearAll={clearAll}
		onClose={() => (drawer = false)}
	/>
{/if}

{#if asking}
	<Update
		onDownload={() => {
			const record = current();
			if (record) downloadMarkdown(record);
		}}
		onUpdate={update}
		onClose={() => (asking = false)}
	/>
{/if}

<style>
	/* The name and the mark before it, holding the head's start; the controls after it sit
	   at the end of the line. */
	.name {
		display: flex;
		align-items: center;
		gap: var(--qmh-space-2);
		min-width: 0;
		margin-inline-end: auto;
	}

	.icon {
		width: var(--qmh-tap);
		height: var(--qmh-tap);
		object-fit: contain;
	}

	/* One height for the head's presses: the primary stands at the touch floor, so the
	   control beside it does too, and the line reads as one row of buttons. */
	.head > .qm-control {
		min-height: var(--qmh-tap);
	}

	.body {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	.vacant {
		margin: 0;
		padding: var(--qmh-space-4);
	}

	.vacant p {
		margin: 0 0 var(--qmh-space-3);
	}

	.retired,
	.refusal {
		margin: 0;
		padding: var(--qmh-space-2) var(--qmh-space-4);
		border-block-end: var(--qmh-border-width) solid var(--qmh-border);
	}

	.switch {
		padding-inline: var(--qmh-space-4);
		border-block-end: var(--qmh-border-width) solid var(--qmh-border);
	}

	/* The panes meet at a hairline and run to the viewport's edges, as studio's do: the
	   form and the page are the whole screen. */
	.panes {
		gap: var(--qmh-border-width);
		background: var(--qmh-border);
		flex: 1 1 0;
	}

	.pane {
		min-width: 0;
		min-height: 0;
	}

	/* The preview's desk tone under the preview, so the pane does not change tone when
	   the first paint lands (studio's `.pane.paint`). */
	.pane.paint {
		position: relative;
		background: var(--qmh-page);
	}

	/* Laid over the page rather than above it, so the page does not move when it stops
	   answering the form. Its words start on the sheet's edge, the desk's gutter. */
	.stalled {
		position: absolute;
		inset-block-start: 0;
		inset-inline: 0;
		z-index: 1;
		margin: 0;
		padding: var(--qmh-space-2) var(--qmh-space-4);
		font-size: var(--qmh-text-label);
		color: var(--qmh-ink-meta);
		background: var(--qmh-page);
		border-block-end: var(--qmh-border-width) solid var(--qmh-border);
	}
</style>

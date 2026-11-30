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
		Diagnostic,
		Document,
		FontFace,
		OutputFormat,
		Quill
	} from '@quillmark/wasm';
	import type { Quiver } from '@quillmark/quiver';
	import { LABELS as fontLabels, loadSuite } from '@quillmark/fonts';
	import { beginPrint, createRuntime, Preview, saveFile, VisualEditor } from '@quillmark/svelte';
	import type { EditorChange, Landing, Workspace, WorkspaceState } from '@quillmark/svelte';
	import { openQuiver } from '../client/quiver';
	import Choose from './Choose.svelte';
	import Drawer from './Drawer.svelte';
	import Update from './Update.svelte';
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
	import { DEFAULT_APP_STRINGS } from './strings';

	interface Props {
		app: AppConfig;
	}

	let { app }: Props = $props();

	const s = $derived({ ...DEFAULT_APP_STRINGS, ...app.strings?.app });

	/** One save per settled burst, which a reader closing the tab mid-burst still gets. */
	const SAVE_MS = 400;
	/** The wasm compiled into this bundle, which is the release the footer names. */
	const QUILLMARK = __CARRIED__['@quillmark/wasm'];

	/** What a document was opened as. */
	interface Opened {
		id: string;
		ref: string;
		/** The title the quill gives a document nobody has answered. */
		label: string;
		standing: Standing;
		/** Whether this browser holds it yet: a fresh document is kept from its first edit. */
		kept: boolean;
		/** What landing the document stranded, until its first edit. */
		stranded: Diagnostic[];
	}

	/** The document on screen, and the workspace over it. */
	interface Open extends Opened {
		ws: Workspace;
	}

	// Held, not tracked: nothing in the markup reads them.
	let quiver: Quiver | undefined;
	let store: Store | undefined;
	/** What each document was opened as, read when its workspace comes on screen. */
	const opened = new WeakMap<Document, Opened>();

	let booted = $state.raw(false);
	let failed = $state.raw<string | undefined>();
	let open = $state.raw<Open | undefined>();
	/** The workspace's state over the document on screen. */
	let live = $state.raw<WorkspaceState | undefined>();
	/** The faces the suite offers the form's font picker, once the engine has listed them. */
	let fonts = $state.raw<FontFace[]>([]);
	/** A document that would not open, kept as its record. */
	let unopenable = $state.raw<DocRecord | undefined>();
	/** Whether that is because the pack no longer holds its pin. */
	let gone = $state.raw(false);
	/** Whether the landing is up: several quills, and no document chosen. */
	let choosing = $state.raw(false);
	let keeps = $state.raw(false);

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
		if (live.refused.length) return live.refused.some((d) => d.path) ? s.fixFields : s.cantRender;
		if (live.status === 'paint-failed') return s.cantRender;
		if (!live.session) return s.pageLoading;
		return undefined;
	});

	// ── Opening ─────────────────────────────────────────────────────────────────
	/** The quiver is in hand before any open, so the source reads it as it stands. */
	const rt = createRuntime({
		quills: { getQuill: (ref) => quiver!.getQuill(ref) },
		fonts: loadSuite(),
		unmounted: tick,
		onWorkspace: (ws) => {
			// The document going is saved while it still stands.
			flushSave();
			open = ws && { ...opened.get(ws.doc)!, ws };
			live = ws?.state;
			if (!ws) return;
			unopenable = undefined;
			refusal = undefined;
			choosing = false;
			shown = 1;
			void rt.fontFaces(ws.quill).then((faces) => {
				if (rt.workspace === ws) fonts = faces;
			});
		}
	});

	/** Open the document `make` lands in the quill at `ref`, as `as` says it was opened. */
	function openOn(
		ref: string,
		as: Pick<Opened, 'id' | 'label' | 'kept'>,
		make: (quill: Quill) => { doc: Document; stranded: Diagnostic[] }
	): Promise<'opened' | 'kept' | 'superseded'> {
		let next: Opened | undefined;
		return rt.open(
			async () => {
				const quill = await rt.quill(ref);
				const { doc, stranded } = make(quill);
				next = { ...as, ref, standing: standing(ref, app, quiver!), stranded };
				opened.set(doc, next);
				return { quill, doc };
			},
			{
				editor: () => editorRef,
				preview: () => previewRef,
				diagnostics: () => next?.stranded ?? [],
				onState: () => (live = rt.workspace?.state)
			}
		);
	}

	/** What a reader is told when the app itself will not come up. What went wrong is the
	 *  console's: a reader can act on neither a URL nor a stack. */
	function fail(err: unknown): void {
		console.error(err);
		failed = s.cantLoad;
	}

	/** A document that would not open, shown as its record, which still downloads. */
	function standAsRecord(record: DocRecord): void {
		void rt.close();
		unopenable = record;
		gone = standing(record.quill, app, quiver!) === 'missing';
		choosing = false;
		refusal = undefined;
	}

	const labelOf = (ref: string): string =>
		app.quills.find((q) => q.ref === ref)?.title ?? latestFor(ref, app)?.title ?? app.title;

	/** A blank document on `pin`. Kept from its first edit, so a visit that fills nothing in
	 *  leaves nothing behind. */
	async function begin(pin: AppQuill): Promise<void> {
		void store?.setOpened(undefined);
		try {
			await openOn(pin.ref, { id: newId(), label: pin.title, kept: false }, (quill) => ({
				doc: quill.seedDocument(),
				stranded: []
			}));
		} catch (err) {
			fail(err);
		}
	}

	/** A kept document, on the pin it was made on. One that will not open stands as its
	 *  record, with its markdown and the latest form offered. */
	async function resume(record: DocRecord): Promise<void> {
		void store?.setOpened(record.id);
		if (standing(record.quill, app, quiver!) === 'missing') return standAsRecord(record);
		try {
			const core = await rt.core;
			await openOn(
				record.quill,
				{ id: record.id, label: labelOf(record.quill), kept: true },
				(quill) => land(core, quill, record.quill, record.markdown)
			);
		} catch (err) {
			console.error(err);
			standAsRecord(record);
		}
	}

	/** Back to the start: the one quill's blank form, or the landing over several. */
	async function fresh(): Promise<void> {
		if (app.quills.length === 1) return begin(app.quills[0]!);
		unopenable = undefined;
		void store?.setOpened(undefined);
		choosing = true;
		await rt.close();
	}

	// ── Saving ──────────────────────────────────────────────────────────────────
	let saveTimer: ReturnType<typeof setTimeout> | undefined;

	function recordOf(at: Open): DocRecord {
		const { doc, quill } = at.ws;
		return {
			id: at.id,
			title: titleOf(doc.main, quill.schema.main.fields, at.label),
			quill: at.ref,
			edited: Date.now(),
			markdown: doc.toMarkdown()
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
		if (open?.stranded.length) open.stranded = [];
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
		refusal = file
			? undefined
			: at.ws.state.refused.some((d) => d.path)
				? s.fixFields
				: s.cantRender;
		return file;
	}

	async function download(format: 'pdf' | 'docx'): Promise<void> {
		const at = open;
		if (!at || downloading) return;
		downloading = true;
		try {
			const file = await fileOf(at, format);
			if (file)
				saveFile(file.bytes, fileName(recordOf(at).title, format, s.fileUntitled), file.mimeType);
		} catch {
			refusal = s.cantRender;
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
			else if (!printing.print(pdf.bytes)) refusal = s.cantPrint;
		} catch {
			printing.cancel();
			refusal = s.cantRender;
		} finally {
			downloading = false;
		}
	}

	function downloadMarkdown(record: DocRecord): void {
		saveFile(record.markdown, fileName(record.title, 'md', s.fileUntitled), 'text/markdown');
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
		try {
			const core = await rt.core;
			const outcome = await openOn(
				latest.ref,
				{ id: record.id, label: latest.title, kept: true },
				(quill) => land(core, quill, latest.ref, record.markdown)
			);
			if (outcome === 'superseded' || open?.id !== record.id) return;
			void store?.put(recordOf(open));
			void store?.setOpened(record.id);
		} catch (err) {
			console.error(err);
			standAsRecord(record);
		}
	}

	// ── The drawer ──────────────────────────────────────────────────────────────
	async function showDrawer(): Promise<void> {
		flushSave();
		drawer = undefined;
		drawer = (await store?.list()) ?? [];
	}

	async function remove(record: DocRecord): Promise<void> {
		if (!confirm(s.confirmDelete(record.title || s.untitled))) return;
		await store?.remove(record.id);
		if (open?.id === record.id || unopenable?.id === record.id) {
			clearTimeout(saveTimer);
			saveTimer = undefined;
			await fresh();
		}
		drawer = (await store?.list()) ?? [];
	}

	async function clearAll(): Promise<void> {
		if (!confirm(s.confirmClearAll)) return;
		clearTimeout(saveTimer);
		saveTimer = undefined;
		await store?.clear();
		drawer = [];
		if (open?.kept || unopenable) await fresh();
	}

	onMount(() => {
		let cancelled = false;
		(async () => {
			try {
				[, quiver, store] = await Promise.all([
					rt.core,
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
			void rt.dispose();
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
				>{s.myDocuments}</button
			>
		{/if}
		{#if open}
			<button
				class="qm-control"
				type="button"
				data-testid="print"
				disabled={downloading}
				onclick={print}>{s.print}</button
			>
			{#if words}
				<button
					class="qm-control"
					type="button"
					data-testid="download-word"
					disabled={downloading}
					onclick={() => download('docx')}>{s.downloadWord}</button
				>
			{/if}
			<button
				class="qm-app-primary"
				type="button"
				data-testid="download"
				disabled={downloading}
				onclick={() => download('pdf')}>{downloading ? s.preparing : s.downloadPdf}</button
			>
		{/if}
	</header>

	<main class="body">
		{#if failed}
			<p class="qm-status qm-status-error vacant" role="alert">{failed}</p>
		{:else if !booted}
			<p class="qm-status vacant" data-testid="booting">{s.loading}</p>
		{:else if choosing}
			<Choose description={app.description} quills={app.quills} strings={s} onPick={begin} />
		{:else if unopenable}
			{@const latest = latestFor(unopenable.quill, app)}
			<div class="vacant" data-testid="unopenable">
				<p>{gone ? s.gone : s.cantOpen}</p>
				<div class="qm-bar">
					<button class="qm-control" type="button" onclick={() => downloadMarkdown(unopenable!)}
						>{s.downloadMarkdown}</button
					>
					{#if latest && latest.ref !== unopenable.quill}
						<button class="qm-app-primary" type="button" onclick={() => (asking = true)}
							>{s.updateToLatest}</button
						>
					{/if}
				</div>
			</div>
		{:else if open}
			{#if open.standing === 'retired'}
				<div class="qm-bar retired" data-testid="retired" role="status">
					<span>{s.retired}</span>
					{#if latestFor(open.ref, app)}
						<button class="qm-control" type="button" onclick={() => (asking = true)}
							>{s.updateToLatest}</button
						>
					{/if}
				</div>
			{/if}
			{#if refusal}
				<p class="qm-status qm-status-error refusal" data-testid="refusal" role="alert">
					{refusal}
				</p>
			{/if}
			<div class="qm-switch switch" role="group" aria-label={s.visiblePane}>
				<button
					class="qm-control"
					type="button"
					aria-pressed={shown === 1}
					onclick={() => (shown = 1)}>{s.form}</button
				>
				<button
					class="qm-control"
					type="button"
					aria-pressed={shown === 2}
					onclick={() => (shown = 2)}>{s.page}</button
				>
			</div>
			{#key open.ws}
				<div class="qm-split panes" data-qm-show={shown}>
					<section class="pane" aria-label={s.form}>
						<VisualEditor
							class="qm-pane"
							bind:this={editorRef}
							doc={open.ws.doc}
							quill={open.ws.quill}
							diagnostics={live?.diagnostics ?? []}
							onActiveLeafChange={open.ws.editor.onActiveLeafChange}
							onCaretMove={open.ws.editor.onCaretMove}
							onChange={handleChange}
							{fonts}
							{fontLabels}
							strings={app.strings?.editor}
						/>
					</section>
					<section class="pane paint" aria-label={s.page}>
						{#if strip}
							<p class="stalled" data-testid="stalled" role="status">{strip}</p>
						{/if}
						{#if live?.session}
							<Preview
								bind:this={previewRef}
								session={live.session}
								onPick={handlePick}
								onError={open.ws.preview.onError}
								strings={app.strings?.preview}
							/>
						{/if}
					</section>
				</div>
			{/key}
		{/if}
	</main>

	<footer class="qm-bar qm-app-footer">
		<span
			>{s.builtWith}
			<a href="https://github.com/birdorbs/quillmark" rel="noreferrer">Quillmark v{QUILLMARK}</a
			></span
		>
	</footer>
</div>

{#if drawer !== false}
	<Drawer
		records={drawer}
		strings={s}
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
		strings={s}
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

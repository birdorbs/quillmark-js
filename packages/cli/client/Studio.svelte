<!--
  Studio, whole: quills worked live. Pick a quill, edit, watch it paint,
  read what it will not do.

  One document under two surfaces, and the workspace that joins them over the session it
  opens (`createWorkspace`): the editor (left) commits to `open.doc`, the preview (right)
  paints the session and never mutates it. What is studio's own is around them: under the
  threshold a click on the page reveals the editor before the caret lands, and the strip
  over the paint says what refused.

  A document the engine refuses reaches no session, and the editor needs none: it mounts
  on the quill and the document alone, drawing the card the refusal named, while the
  preview says what refused. The edit that answers it tries the open again.

  A repack of the source quiver arrives as one signal, over Vite's socket under the dev
  server and over `quillmark studio`'s event stream otherwise, and is answered by
  minting a fresh `Quiver`: a repack writes a new `quiver.json`, and the quill cache
  lives as long as the quiver does, so the quiver is dropped rather than invalidated.
  The document crosses (INVARIANTS §"The document survives the quill"), which is what
  makes an edit to a schema an edit to the thing the author is holding.

  The same client is the app `serve` and `build` lay: the page stamps whether the author's
  controls show (Edit source, the Examples switch, the version stamp and where in the quill's
  own files a failure is), and without them a quill opens on its example, which Start
  blank clears to the seed.

  Studio stores no document, so a boot is a seed or the quill's example and a reload is
  the reseed: the carry is what keeps an edited `default:` off a field the document
  holds, and F5 is what puts it back (INVARIANTS §"The document is the blueprint's"). What
  outlives a boot is which quill, in the URL, since a link names it (`link.ts`), and
  whether a quill opens on its example, in the browser, since it is the author's habit
  rather than the link's (`examples.ts`).
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { CoreSurface, Diagnostic, Document, Engine, Quill, FontFace } from '@quillmark/wasm';
	import type { Quiver } from '@quillmark/quiver';
	import { createWorkspace, init, Preview, VisualEditor } from '@quillmark/svelte';
	import type {
		EditorChange,
		EditorError,
		Landing,
		Workspace,
		WorkspaceState
	} from '@quillmark/svelte';
	import Picker from './Picker.svelte';
	import Markdown from './Markdown.svelte';
	import { examplesOn, sayExamples } from './examples';
	import { askedRef, sayRef } from './link';
	import {
		catalogOf,
		followRepacks,
		openQuiver,
		authorControls,
		stampedSite,
		type Catalog,
		type Site
	} from './quiver';
	import { openRef, type Opened } from './open';
	import { engineOverSuite, facesFor, fontLabels } from './engine';
	import { diagnosticsOf, messageOf, placeOf } from './notes';
	import { save } from './save';

	/** The dev server's signal that a repack landed. */
	const REPACKED = 'studio:quiver-repacked';
	/** The wasm compiled into this bundle, one of the four the build stamps. */
	const WASM = __CARRIED__['@quillmark/wasm'];

	type Phase =
		| { kind: 'booting' }
		| { kind: 'opening'; ref: string }
		| { kind: 'ready' }
		| { kind: 'failed'; message: string };

	/** The document on screen, and the workspace over it. */
	interface Mounted extends Opened {
		ws: Workspace;
	}

	// Held, not tracked: nothing in the markup reads them.
	let engine: Engine | undefined;
	let quiver: Quiver | undefined;
	let core: CoreSurface | undefined;

	let phase = $state.raw<Phase>({ kind: 'booting' });
	let catalog = $state.raw<Catalog | undefined>();
	const site: Site | undefined = stampedSite();
	/** Whether the author's controls show; the app hides them. */
	const author = authorControls();
	let picked = $state.raw<{ name: string; version: string } | undefined>();
	let open = $state.raw<Mounted | undefined>();
	/** The workspace's state over the document on screen. */
	let live = $state.raw<WorkspaceState | undefined>();
	/** The faces the suite offers the editor's font picker, once a session has loaded them. */
	let fonts = $state.raw<FontFace[]>([]);
	/** The document as text, kept across an open that materialized no quill. */
	let held = $state.raw<string | undefined>();
	/** The `?quill=` a link asked for that names nothing served, said until the next pick. */
	let missed = $state.raw<string | undefined>();
	/** Whether the reader has edited the document on screen since it opened. */
	let edited = $state.raw(false);

	// ── The errors ──────────────────────────────────────────────────────────────
	/** The diagnostics of a throw outside the workspace: a quiver or a quill that would not
	 *  open. The next state the workspace reports replaces it. */
	let thrown = $state.raw<Diagnostic[]>([]);
	/** What a surface last reported: an edit the store does not hold, a page that would not
	 *  paint. It reaches the strip, not the editor, and holds until the next edit lands. */
	let surfaced = $state.raw<EditorError | undefined>();
	/** What the last carry stranded; dropped at the first edit. */
	let carried = $state.raw<Diagnostic[]>([]);
	/** What the last emit refused. Its own slot: a session that paints can still fail to
	 *  write a file. */
	let unemitted = $state.raw<Diagnostic[]>([]);

	/** The first diagnostic of the throw naming a place in the quill's source. */
	const placed = $derived(thrown.find((d) => d.location));
	/**
	 * What the strip over the paint stands for. Five failures reach it and one is shown, in
	 * this order: a render build that trapped, a compile or open the engine refused, what a
	 * surface reported, an emit that would not write the file. `at` is the failure's place, or
	 * a surface's error code.
	 */
	const halt = $derived.by(() => {
		if (!open) return undefined;
		if (live?.status === 'trapped')
			return {
				said: 'Engine stopped',
				at: undefined,
				message: 'The render engine failed and cannot recover. Reload the page to preview again.'
			};
		const refused = live?.refused.length ? live.refused : thrown;
		if (surfaced && !refused.length)
			return {
				said: surfaced.code === 'paint-failed' ? 'Paint failed' : 'Editor error',
				at: surfaced.code,
				message: surfaced.message
			};
		const set = refused.length ? refused : unemitted;
		if (!set.length) return undefined;
		const said = refused.length
			? live?.session
				? 'Compile failed'
				: 'Open failed'
			: 'Download failed';
		const note = set.find((d) => d.location) ?? set[0]!;
		return {
			said,
			at: author && note.location ? placeOf(note.location) : undefined,
			message: note.message
		};
	});

	/** Whether the form has nothing to draw: a main kind with no field and no body, no card
	 *  kind to add and no card in the document, which is how `adopt` leaves a quill. */
	const formless = $derived.by(() => {
		if (!open) return false;
		const schema = open.quill.schema;
		const kinds = Object.keys(schema);
		return (
			kinds.length === 1 &&
			Object.keys(schema.main.fields).length === 0 &&
			schema.main.body == null &&
			open.doc.cardCount === 0
		);
	});

	/** Whether a repack put the document where it is; an import says nothing. */
	let repacked = $state.raw(false);

	// Surface handles the workspace reaches the two surfaces through.
	let editorRef: { setCaret(at: Landing): Promise<void> } | undefined = $state.raw();
	let previewRef: ReturnType<typeof Preview> | undefined = $state.raw();

	/** Which of the split's two tracks is showing; read only under the preset's threshold. */
	let shown = $state.raw<1 | 2>(1);

	/** The verbs' list, a menu where the head is narrow and a row where it is not. */
	let menu: HTMLElement | undefined = $state.raw();

	/** The menu opens on its first verb, so a keyboard lands in what it opened. */
	function opened(event: ToggleEvent): void {
		if (event.newState === 'open')
			menu?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
	}

	/** Run a verb from the list, closing the menu first where it is one: a download or a
	 *  panel opened from it is the answer, and the menu left open would cover it. */
	function act(verb: () => unknown): void {
		if (menu?.matches(':popover-open')) menu.hidePopover();
		void verb();
	}

	// ── Opening ─────────────────────────────────────────────────────────────────
	/** Whether an open is in flight: the picker is inert while one is. */
	const busy = $derived(phase.kind === 'booting' || phase.kind === 'opening');

	/** The open in progress; the loser of two overlapping opens drops what it built. */
	let turn = 0;

	function loadFaces(from: Engine, quill: Quill, mine: number): void {
		void facesFor(from, quill).then((faces) => {
			if (mine === turn) fonts = faces;
		});
	}

	/** Take in what the workspace over the document on screen reports. */
	function track(state: WorkspaceState, at: Mounted, mine: number): void {
		const had = live?.session;
		live = state;
		thrown = [];
		writes = state.formats.includes('pdf');
		words = state.formats.includes('docx');
		if (state.session && !had) {
			phase = { kind: 'ready' };
			loadFaces(engine!, at.quill, mine);
		} else if (state.status === 'trapped') {
			// The strip over the paint says why; the picker stands free, though every open
			// after a trap ends the same way.
			phase = { kind: 'ready' };
		} else if (!state.session && state.status === 'refused') {
			// Failed with the surfaces up: the head says the state, and the strip over the
			// preview says what the engine would not take.
			phase = { kind: 'failed', message: state.refused[0]!.message };
		}
	}

	/**
	 * Replace what is mounted with `ref`, over `carry` when the document should cross. The
	 * surfaces go before the old workspace frees its session, and the old document after.
	 */
	async function mount(ref: string, carry?: string, example = examples): Promise<void> {
		if (!engine || !quiver) return;
		const from = engine;
		const mine = ++turn;
		phase = { kind: 'opening', ref };
		const previous = open;
		open = undefined;
		live = undefined;
		await previous?.ws.dispose(tick);
		previous?.doc.free();
		surfaced = undefined;
		unemitted = [];
		try {
			const next = await openRef(quiver, ref, carry, example);
			if (mine !== turn) return next.doc.free();
			held = undefined;
			thrown = [];
			carried = next.carry.stranded;
			const ws = createWorkspace({
				engine: from,
				quill: next.quill,
				doc: next.doc,
				editor: () => editorRef,
				preview: () => previewRef,
				diagnostics: () => [...carried, ...unemitted],
				onState: (state) => {
					if (open?.ws === ws) track(state, open, mine);
				}
			});
			open = { ...next, ws };
			live = ws.state;
			edited = false;
		} catch (err) {
			if (mine !== turn) return;
			// No quill to stand a surface on, so the panes go and the room they had says
			// why. The document waits it out as text.
			held = carry;
			thrown = diagnosticsOf(err);
			carried = [];
			phase = { kind: 'failed', message: messageOf(err) };
		}
	}

	// ── The door ────────────────────────────────────────────────────────────────
	/** The document as text while the door is open, taken when it opened: an edit mutates
	 *  the document in place, so a derivation over it would go stale. Undefined is shut. */
	let sourceText = $state.raw<string | undefined>();

	/** Whether there is a document to read at all: the session's, or the text a failed
	 *  open left held. */
	const carrying = $derived(open !== undefined || held !== undefined);

	function openSource(): void {
		sourceText = open ? open.doc.toMarkdown() : held;
	}

	/**
	 * Land `text` as the document, which is the repack's carry with a different source.
	 * Resolves to what refused it, or to `undefined` once it is mounted. The file names its
	 * own quill and is believed (INVARIANTS §"The document has doors").
	 */
	async function applyMarkdown(text: string): Promise<string | undefined> {
		let asked: string;
		let probe: Document | undefined;
		try {
			// Quill-free, so the ref is read before anything is opened against it.
			probe = core!.Document.parse(text);
			asked = probe.quillRef;
		} catch (err) {
			return messageOf(err);
		} finally {
			probe?.free();
		}
		// A selector is honoured, `usaf_memo@0.3` being how a document pins a line.
		const at = resolved(quiver!, asked) ?? picked;
		if (!at) return 'there are no quills to open';
		sourceText = undefined;
		repacked = false;
		picked = at;
		held = undefined;
		await mount(`${at.name}@${at.version}`, text);
		return undefined;
	}

	// ── The examples ────────────────────────────────────────────────────────────
	/** Whether a quill opens on its example document rather than the seed. */
	let examples = $state.raw(!author || examplesOn());

	/** Either way the quill opens afresh, discarding the document in hand. */
	async function toggleExamples(): Promise<void> {
		examples = !examples;
		sayExamples(examples);
		const at = open;
		if (!at) return;
		repacked = false;
		await mount(at.ref);
	}

	/** The reader's way off the example to the blank form, asking first over their edits. A
	 *  pick or a reload opens on the example again. */
	async function startBlank(): Promise<void> {
		const at = open;
		if (!at || (edited && !window.confirm('Discard your edits and start from a blank form?')))
			return;
		await mount(at.ref, undefined, false);
	}

	// ── The file ────────────────────────────────────────────────────────────────
	/** Whether the quill on screen writes a document as one file, which `pdf` is and the
	 *  raster formats are not. Latched from the open so the control holds its place. */
	let writes = $state.raw(false);
	/** Whether it writes Word, which a Typst quill does and an acroform one does not. */
	let words = $state.raw(false);

	/**
	 * The document out as the file a reader keeps, named by its ref as the API names it,
	 * `invoice-0.1.0.pdf`.
	 * It renders the compiled snapshot the preview is painting, so the file is the paint. A
	 * refusal lands in `unemitted`, its own lane beside the compile's.
	 */
	function download(format: 'pdf' | 'docx'): void {
		const at = open;
		const session = live?.session;
		if (!at || !session) return;
		const was = unemitted;
		try {
			const [artifact] = session.render({ format }).artifacts;
			if (!artifact) throw new Error(`${at.quill.backendId} emitted no ${format}`);
			unemitted = [];
			save(artifact.bytes, `${at.ref.replace('@', '-')}.${format}`, artifact.mimeType);
		} catch (err) {
			unemitted = diagnosticsOf(err);
		}
		// The editor's diagnostics carry the emit's, and are re-read at a compile.
		if (was.length || unemitted.length) at.ws.wrote(true);
	}

	/** A pick is a different document, so nothing crosses. */
	async function pick(name: string, version: string): Promise<void> {
		picked = { name, version };
		held = undefined;
		await mount(`${name}@${version}`);
	}

	/** `asked` as the quiver resolves it, or undefined where it does not. */
	function resolved(from: Quiver, asked: string): { name: string; version: string } | undefined {
		try {
			const [name, version] = from.resolve(asked).split('@');
			return { name: name!, version: version! };
		} catch {
			return undefined;
		}
	}

	/**
	 * The quill a boot opens: what the URL asks for where the quiver holds it, else the
	 * catalog's first; the write below corrects the address bar.
	 */
	function firstOpen(from: Quiver, next: Catalog): { name: string; version: string } | undefined {
		const asked = askedRef();
		const at = asked === undefined ? undefined : resolved(from, asked);
		if (at) return at;
		missed = asked;
		const first = next.quills[0];
		if (!first) return undefined;
		return { name: first.name, version: first.versions[0] };
	}

	// The address bar names the quill on screen, whichever way it got there
	// (INVARIANTS §"Opened, not stood on"). It waits on a quill so it does not clear the URL
	// before the boot has read it.
	$effect(() => {
		if (picked) sayRef(`${picked.name}@${picked.version}`);
	});

	/**
	 * A repack landed: mint a fresh `Quiver`, re-read the catalog, and carry the document
	 * into the quill that came out; a ref that vanished falls back to the catalog.
	 */
	async function reload(): Promise<void> {
		repacked = true;
		const carry = open ? open.doc.toMarkdown() : held;
		let next: Catalog;
		try {
			quiver = await openQuiver();
			next = catalogOf(quiver);
			catalog = next;
		} catch (err) {
			thrown = diagnosticsOf(err);
			phase = { kind: 'failed', message: messageOf(err) };
			return;
		}
		const at = picked;
		if (at && next.quills.some((q) => q.name === at.name && q.versions.includes(at.version)))
			return mount(`${at.name}@${at.version}`, carry);
		// The ref went away under the author (a version directory renamed), so the
		// document has nothing to land in: whatever the catalog holds now, seeded.
		const first = next.quills[0];
		if (!first) {
			thrown = [];
			phase = { kind: 'failed', message: 'there are no quills to open' };
			return;
		}
		await pick(first.name, first.versions[0]);
	}

	// A reader filling in a form loses it to a stray reload or swipe back, and nothing is
	// stored to bring it back, so the browser asks first. Studio's reload is the reseed an
	// author asks for.
	function beforeUnload(event: BeforeUnloadEvent): void {
		if (!author && edited) event.preventDefault();
	}

	/** A pick from the picker: the reader chose, so a missed link is no longer the news. */
	function chose(name: string, version: string): void {
		missed = undefined;
		void pick(name, version);
	}

	// ── The surfaces ────────────────────────────────────────────────────────────
	function handleChange(change: EditorChange): void {
		// The carry's diagnostics describe the document as it arrived; an edit makes
		// them history, and the schema producer speaks for it from here. The last emit's
		// refusal goes with them, being about the document that was in hand when it ran.
		edited = true;
		missed = undefined;
		if (carried.length) carried = [];
		if (unemitted.length) unemitted = [];
		surfaced = undefined;
		open?.ws.editor.onChange(change);
	}

	/** The caret and the reveal together: under the threshold a caret placed in the hidden
	 *  track needs the reveal first, which `setCaret` already waits out. Above it the write
	 *  is a no-op. */
	function handlePick(at: Landing): void {
		shown = 1;
		open?.ws.preview.onPick(at);
	}

	/** Both surfaces report here; only `commit-lost` and `paint-failed` reach the strip. */
	function handleSurfaceError(err: EditorError): void {
		if (err.code === 'commit-lost' || err.code === 'paint-failed') surfaced = err;
	}

	function handlePreviewError(err: EditorError): void {
		handleSurfaceError(err);
		open?.ws.preview.onError(err);
	}

	onMount(() => {
		let cancelled = false;
		(async () => {
			// The suite downloads beside the core and the quiver, and the engine is built over
			// it before the first open.
			const built = engineOverSuite();
			built.catch(() => {});
			try {
				// `init` instantiates the core and latches the surface the editor's codec
				// reads synchronously. The quiver needs no core to open, and awaits the
				// same memoized gate to materialize a quill.
				[core, quiver] = await Promise.all([init(), openQuiver()]);
				const next = catalogOf(quiver);
				catalog = next;
				const at = firstOpen(quiver, next);
				if (!at) throw new Error('there are no quills to open');
				if (cancelled) return;
				const ready = await built;
				if (cancelled) return;
				engine = ready;
				await pick(at.name, at.version);
			} catch (err) {
				if (!cancelled) {
					thrown = diagnosticsOf(err);
					phase = { kind: 'failed', message: messageOf(err) };
				}
			}
		})();

		// The repack signal: the dev server's socket where there is one, the loop's stream
		// otherwise. A deployed studio has neither, and nothing to repack.
		const hot = import.meta.hot;
		hot?.on(REPACKED, reload);
		const unfollow = hot ? undefined : followRepacks(() => void reload());

		return () => {
			cancelled = true;
			hot?.off(REPACKED, reload);
			unfollow?.();
			const at = open;
			open = undefined;
			if (at) void at.ws.dispose().then(() => at.doc.free());
		};
	});
</script>

<svelte:window onbeforeunload={beforeUnload} />

<div class="qm-workspace">
	<header class="qm-bar head">
		<!-- One head for both presets, one row at every width. Wide, it reads the site, the
		     form, then the page's verbs at the line's end. Narrow, the form is the title, and
		     the pane switch and the actions menu take the end: the site's name and every verb
		     move into the menu, so the form starts under one band. Studio adds its
		     instruments to the verbs and says whose surface it is over the name. -->
		<div class="site">
			{#if author}
				<span class="mark">Quillmark Studio</span>
			{/if}
			{#if site}
				<h1 class="name" data-testid="site-name">{site.name}</h1>
				{#if site.description}
					<!-- Its title holds it untruncated (INVARIANTS §"Opened, not stood on"). -->
					<p class="said" data-testid="site-said" title={site.description}>
						{site.description}
					</p>
				{/if}
			{/if}
		</div>
		{#if catalog}
			<Picker {catalog} {picked} disabled={busy} onPick={chose} {author} />
		{/if}
		<span class="state">
			{#if phase.kind === 'booting'}
				<span class="qm-status" data-testid="phase">Opening…</span>
			{:else if phase.kind === 'opening'}
				<span class="qm-status" data-testid="phase">Opening{author ? ` ${phase.ref}` : ''}…</span>
			{:else if phase.kind === 'failed'}
				<!-- The head says the state; what went wrong is a sentence, and it belongs
				     where the panes were rather than on one line of chrome. -->
				<span class="qm-status qm-status-error" data-testid="phase">Open failed</span>
				{#if held}
					<!-- The document is not gone with the quill that would not open: it waits
					     as text for the repack that fixes it. -->
					<span class="qm-status" data-testid="held">Document held</span>
				{/if}
			{:else if missed !== undefined}
				<!-- A sentence rather than a state word: the link the reader followed is the
				     news, and the form on screen is not the one it named. -->
				<span class="qm-status" role="status" data-testid="missed"
					>{author
						? `No quill named “${missed}” is here, so the first one is open.`
						: 'The form that link names isn’t here, so the first form is open.'}</span
				>
			{:else if repacked && open && (open.carry.how === 'carried' || open.carry.how === 'reseeded')}
				<!-- An open session says so by painting the page, so the only word here is
				     what a repack did to the document that was already in hand. -->
				<span class="qm-status" data-testid="phase"
					>Repacked · document {open.carry.how === 'carried' ? 'carried' : 'reseeded'}</span
				>
			{/if}
		</span>
		{#if open}
			<!-- The preset draws this only under its threshold, where the split shows one
			     track. One switch rather than two segments, so neither icon is a dead target:
			     a tap anywhere flips the pane, and the thumb says which is open. -->
			<div class="qm-switch view">
				<button
					class={['flip', { on: shown === 2 }]}
					type="button"
					role="switch"
					aria-label="Preview"
					aria-checked={shown === 2}
					title={shown === 2 ? 'Show the form' : 'Show the preview'}
					data-testid="show-preview"
					onclick={() => (shown = shown === 2 ? 1 : 2)}
				>
					<span class="thumb" aria-hidden="true"></span>
					<span class={['cell', { lit: shown === 1 }]} aria-hidden="true">
						<svg viewBox="0 0 24 24"
							><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" /><path
								d="M14.5 5.5l3 3"
							/></svg
						>
					</span>
					<span class={['cell', { lit: shown === 2 }]} aria-hidden="true">
						<svg viewBox="0 0 24 24"
							><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle
								cx="12"
								cy="12"
								r="3"
							/></svg
						>
					</span>
				</button>
			</div>
		{/if}
		<!-- The verbs: inline where the head has the room, and a menu under the ⋮ where it
		     does not. One list either way, so a control has one place in the markup. -->
		<button
			class="more"
			type="button"
			popovertarget="actions"
			aria-label="More"
			title="More"
			data-testid="more"
		>
			<svg viewBox="0 0 24 24" aria-hidden="true"
				><circle cx="12" cy="5" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle
					cx="12"
					cy="19"
					r="1.5"
				/></svg
			>
		</button>
		<div class="actions" id="actions" popover="auto" bind:this={menu} ontoggle={opened}>
			{#if site}
				<!-- The menu is where a narrow head keeps the site's name: the title the head
				     shows there is the form's. -->
				<div class="whose" aria-hidden="true">
					<span class="whose-name">{site.name}</span>
					{#if site.description}<span class="whose-said">{site.description}</span>{/if}
				</div>
			{/if}
			{#if author}
				<!-- The wasm release that painted what is on screen. A client renders through the
				     wasm it was built with while the author's gate runs whatever they installed,
				     and nothing at runtime reconciles the two, so the version is stated rather
				     than left to `npm ls` — which the reader of a client served from elsewhere
				     cannot run. -->
				<span class="qm-readout engine" data-testid="engine">wasm {WASM}</span>
				<button
					class="qm-control tool"
					type="button"
					data-testid="examples"
					aria-pressed={examples}
					disabled={busy}
					onclick={() => act(toggleExamples)}>Examples</button
				>
				<!-- The document's two doors (INVARIANTS §"Opened, not stood on"). The source goes
				     both ways through the panel; the file goes one way and needs none, so the
				     press is the whole of it. -->
				<button
					class="qm-control tool"
					type="button"
					data-testid="edit-source"
					disabled={!carrying}
					onclick={() => act(openSource)}>Edit source</button
				>
			{/if}
			{#if !author && open?.carry.how === 'example'}
				<button
					class="qm-control tool"
					type="button"
					data-testid="start-blank"
					disabled={busy}
					onclick={() => act(startBlank)}>Start blank</button
				>
			{/if}
			{#if writes}
				<!-- What the page is for, so the one filled button on it. Word beside it,
				     plainer, where the quill writes it. -->
				<button
					class="qm-control file primary"
					type="button"
					data-testid="download-doc"
					disabled={!live?.session}
					onclick={() => act(() => download('pdf'))}>Download PDF</button
				>
			{/if}
			{#if words}
				<button
					class="qm-control file"
					type="button"
					data-testid="download-word"
					disabled={!live?.session}
					onclick={() => act(() => download('docx'))}>Download Word</button
				>
			{/if}
		</div>
	</header>

	{#if open}
		<!-- Both surfaces bind their handles once, on mount: `mount()` clears `open`
		     and waits a tick before freeing anything, so a new session arrives as a
		     remount of this block rather than as a prop swap the preview would
		     refuse to rebind. -->
		<main class="body">
			<div class="qm-split panes" data-qm-show={shown}>
				<section class="pane" aria-label="Editor">
					{#if formless}
						<!-- An empty card says nothing, so the room it took names the file the form
						     is drawn from and what to write there. -->
						<div class="formless">
							<div class="qm-panel qm-measure note" data-testid="formless">
								<p>
									This form is empty because <code>Quill.yaml</code> declares no field and no body for
									it.
								</p>
								{#if author}
									<p>
										Add fields under <code>schema.main.fields</code> in <code>Quill.yaml</code>;
										<code>quillmark studio</code>
										repacks on save.
										<a
											href="https://quillmark.dev/quills/wrapping-typst-templates/"
											target="_blank"
											rel="noreferrer">Wrapping a Typst template</a
										>
										walks through it, and so does <code>npx quillmark docs from-typst</code>.
									</p>
								{/if}
							</div>
						</div>
					{:else}
						<VisualEditor
							class="qm-pane"
							bind:this={editorRef}
							doc={open.doc}
							quill={open.quill}
							diagnostics={live?.diagnostics ?? []}
							onActiveLeafChange={open.ws.editor.onActiveLeafChange}
							onCaretMove={open.ws.editor.onCaretMove}
							onChange={handleChange}
							onError={handleSurfaceError}
							{fonts}
							{fontLabels}
						/>
					{/if}
				</section>
				<section class="pane paint" aria-label="Preview">
					{#if halt}
						<!-- A document that reaches no paint is a state of the paint, not a row under
						     it: the failure at the surface it is about, carrying the place to open
						     (INVARIANTS §"The errors"). The label says which it stands over: a stale
						     paint, none, a paint an editor error may have left behind the editor, or
						     a paint that is whole and would not be written out. -->
						<div class="stalled" data-testid="stalled" role="status">
							<span class="qm-status qm-status-error">{halt.said}</span>
							{#if halt.at}
								<span class="qm-readout at">{halt.at}</span>
							{/if}
							<span class="what">{halt.message}</span>
						</div>
					{/if}
					{#if live?.session}
						<Preview
							bind:this={previewRef}
							session={live.session}
							onPick={handlePick}
							onError={handlePreviewError}
						/>
					{/if}
				</section>
			</div>
		</main>
	{:else}
		<!-- No quill materialized, so there is no schema to draw a document against: the room
		     the panes had says why, the message where the paint would be and the line of
		     source it failed at under it. -->
		<main class="vacant">
			{#if phase.kind === 'failed'}
				<p class="reason" data-testid="reason">{phase.message}</p>
				{#if author && placed?.location}
					<!-- A `Quill.yaml` mid-edit is what lands here, and the line it failed at is
					     what the author does next. -->
					<span class="qm-readout at" data-testid="reason-at">{placeOf(placed.location)}</span>
				{/if}
			{/if}
		</main>
	{/if}
</div>

<!-- Mounted only while open, which is what makes every opening a fresh read of the
     document as it then stands. -->
{#if sourceText !== undefined && picked}
	<Markdown
		text={sourceText}
		ref={`${picked.name}@${picked.version}`}
		onApply={applyMarkdown}
		onClose={() => (sourceText = undefined)}
	/>
{/if}

<style>
	/* The shell's shape is the preset's: the pinned bands, the row a band puts its parts
	   on, the split's tracks (THEMING §"The shell"). What each band is made of is studio's,
	   and it is made like an app: no maximum to hold its content to, so the head's rule
	   runs the width of the viewport, and one row at the head's own depth at every width,
	   since every row of chrome is height the form does not get. */
	.head {
		flex-wrap: nowrap;
		min-block-size: var(--st-head);
		padding: var(--qmh-space-2) var(--qmh-space-4);
		border-block-end: var(--qmh-border-width) solid var(--qmh-border);
		background: var(--qmh-surface);
	}

	/* Whose surface this is, over the name: the label rung in the meta ink, a caption
	   rather than a brand, since the site's name is what the page is about. */
	.mark {
		font-size: var(--qmh-text-meta);
		font-weight: var(--qmh-weight-mid);
		line-height: var(--qmh-leading-tight);
		color: var(--qmh-ink-meta);
	}

	/* The site, as the page's one heading: its name at the title rung and the sentence
	   under it in the meta ink. The block yields first, its sentence truncating, so the
	   picker and the verbs keep the line. A rule after it parts the site from the form, as
	   a crumb's separator would. */
	.site {
		display: flex;
		flex-direction: column;
		flex: 0 1 auto;
		min-width: 0;
		max-width: 28rem;
		padding-inline-end: var(--qmh-space-4);
		border-inline-end: var(--qmh-border-width) solid var(--qmh-border);
	}

	.site:empty {
		display: none;
	}

	.name {
		margin: 0;
		font-size: var(--qmh-text-title);
		font-weight: var(--qmh-weight-strong);
		line-height: var(--qmh-leading-tight);
		color: var(--qmh-ink);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.said {
		margin: 0;
		font-size: var(--qmh-text-label);
		line-height: var(--qmh-leading-tight);
		color: var(--qmh-ink-meta);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* The phase reads off the end of the line, taking the room between the picker and the
	   verbs, so neither moves when it clears. Its own row treatment, because this end can carry two independent
	   readings at once (the open failed, the document is held) and at a word-space
	   they read as one sentence. */
	.state {
		display: flex;
		flex: 1 1 auto;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: baseline;
		gap: var(--qmh-space) var(--qmh-space-4);
		min-width: 0;
	}

	/* The verbs, as a row at the line's end where the head has the room. The list is a
	   popover so the narrow head can open it as a menu; here its every popover default
	   is taken back, so it lays out as the row it is. */
	.actions {
		display: flex;
		align-items: center;
		gap: var(--qmh-space-2);
		position: static;
		inset: auto;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		overflow: visible;
		inline-size: auto;
		block-size: auto;
	}

	.whose,
	.more {
		display: none;
	}

	/* Beside the tools, in the meta ink: a fact about the build, read once and not
	   watched. */
	.engine {
		color: var(--qmh-ink-meta);
		white-space: nowrap;
	}

	/* A verb's box at the head's control height, in the page's face. */
	.tool,
	.file {
		min-block-size: var(--st-control);
		padding-inline: var(--qmh-space-3);
		font-weight: var(--qmh-weight-mid);
		text-align: center;
		white-space: nowrap;
	}

	/* The filled one, which the page is for. The deployment's accent where its theme
	   sets one, else the ink, so the one action reads as the one action. */
	.primary {
		background: var(--st-primary);
		border-color: var(--st-primary);
		color: var(--qmh-surface);
	}

	.primary:hover {
		background: var(--st-primary-hover);
		border-color: var(--st-primary-hover);
	}

	/* The plain one stands on the head's own plate, outlined, so it reads as the second
	   choice rather than as a control turned off. */
	.file:not(.primary) {
		background: var(--qmh-surface);
	}

	.file:not(.primary):hover {
		background: var(--qmh-surface-hover);
	}

	.primary:disabled {
		background: var(--qmh-surface);
		border-color: var(--qmh-border);
		color: var(--qmh-ink-meta);
	}

	/* The pane switch: a track with a thumb under two icons. The preset decides when it
	   is drawn; it stands its own size rather than the band's even halves. */
	.view {
		flex: 0 0 auto;
		align-items: center;
	}

	/* The preset stands a switch band's controls at the touch floor; this one draws a
	   shallower track and reaches the floor with its press instead. */
	.view > .flip {
		min-block-size: 0;
	}

	/* A segmented track, the platform's own shape for a two-way choice: a recessed
	   track, a raised thumb under the open pane, and radii that nest, the thumb's corner
	   the track's less the gap between them. No stroke on either: the track's tone and
	   the thumb's lift are the two edges. The press reaches past the drawn track to the
	   touch floor. */
	.flip {
		position: relative;
		display: grid;
		grid-template-columns: 1fr 1fr;
		padding: var(--qmh-space-half);
		border: 0;
		border-radius: var(--qmh-radius);
		background: var(--st-track);
		color: inherit;
		cursor: pointer;
	}

	.flip::after {
		content: '';
		position: absolute;
		inset-inline: 0;
		inset-block: calc((var(--st-cell-block) + var(--qmh-space) - var(--qmh-tap)) / 2);
	}

	.thumb {
		position: absolute;
		inset-block: var(--qmh-space-half);
		inset-inline-start: var(--qmh-space-half);
		inline-size: calc(50% - var(--qmh-space-half));
		border-radius: calc(var(--qmh-radius) - var(--qmh-space-half));
		background: var(--st-thumb);
		box-shadow: var(--st-lift);
		transition: translate var(--st-slide) var(--st-slide-ease);
	}

	.flip.on .thumb {
		translate: 100% 0;
	}

	.cell {
		position: relative;
		display: grid;
		place-items: center;
		inline-size: var(--st-cell-inline);
		block-size: var(--st-cell-block);
		color: var(--qmh-ink-meta);
		transition: color var(--qmh-duration) var(--qmh-ease-reverse);
	}

	.cell svg {
		inline-size: var(--st-glyph);
		block-size: var(--st-glyph);
		stroke-width: 1.75;
	}

	.cell.lit {
		color: var(--qmh-ink);
	}

	/* Forced colours drop the thumb's fill and lift, so the open pane keeps an outline. */
	@media (forced-colors: active) {
		.cell.lit {
			outline: var(--qmh-border-width) solid CanvasText;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.thumb {
			transition: none;
		}
	}

	svg {
		inline-size: var(--st-icon);
		block-size: var(--st-icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.more svg {
		fill: currentColor;
		stroke: none;
	}

	/* Narrow, as the preset's threshold is: the site's block goes to the screen reader
	   and the menu, the form's picker is the title, and the switch and the ⋮ end the
	   line. The phase drops to a line of its own under it, which is rare and says news. */
	@media (width < 50rem), (height < 30rem) {
		.head {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto auto;
			gap: var(--qmh-space) var(--qmh-space-2);
			padding-inline: var(--qmh-space-2);
		}

		.site {
			position: absolute;
			inline-size: 1px;
			block-size: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.state {
			order: 1;
			grid-column: 1 / -1;
			justify-content: flex-start;
			padding-inline: var(--qmh-space-2);
		}

		.state:empty {
			display: none;
		}

		.more {
			display: grid;
			place-items: center;
			flex: 0 0 auto;
			inline-size: var(--qmh-tap);
			block-size: var(--qmh-tap);
			padding: 0;
			border: 0;
			border-radius: var(--qmh-radius);
			background: none;
			color: var(--qmh-ink);
			cursor: pointer;
		}

		.more:hover {
			background: var(--qmh-surface-hover);
		}

		/* The list as a menu: shut until the ⋮ opens it, then a plate under the head's
		   end, its verbs a column of rows at the touch floor. */
		.actions:not(:popover-open) {
			display: none;
		}

		.actions {
			position: fixed;
			inset: auto;
			inset-block-start: calc(var(--st-head) - var(--qmh-space));
			inset-inline-end: var(--qmh-space-2);
			flex-direction: column;
			align-items: stretch;
			gap: 0;
			inline-size: min(var(--st-menu), 100vw - var(--qmh-space-4));
			padding: var(--qmh-space);
			border: var(--qmh-border-width) solid var(--qmh-border);
			border-radius: var(--qmh-radius);
			background: var(--qmh-surface);
			box-shadow: var(--st-float);
		}

		.whose {
			display: grid;
			gap: var(--qmh-space-half);
			padding: var(--qmh-space-2) var(--qmh-space-3) var(--qmh-space-3);
			margin-block-end: var(--qmh-space);
			border-block-end: var(--qmh-border-width) solid var(--qmh-border);
		}

		.whose-name {
			font-weight: var(--qmh-weight-strong);
			line-height: var(--qmh-leading-tight);
		}

		.whose-said {
			font-size: var(--qmh-text-label);
			line-height: var(--qmh-leading-tight);
			color: var(--qmh-ink-meta);
		}

		.engine {
			padding: var(--qmh-space-2) var(--qmh-space-3);
		}

		.tool,
		.file {
			min-block-size: var(--qmh-tap);
			padding-inline: var(--qmh-space-3);
			border-color: transparent;
			background: none;
			color: var(--qmh-ink);
			text-align: start;
		}

		.tool:hover,
		.file:hover {
			background: var(--qmh-surface-hover);
		}

		.primary:hover {
			background: var(--qmh-surface-hover);
		}

		/* A switch in a menu is a row with a tick, which the screen reader hears as
		   pressed and so skips. */
		.tool[aria-pressed='true']::after {
			content: '✓' / '';
			float: inline-end;
		}

		/* The one the page is for keeps its weight where it loses its fill. */
		.primary {
			font-weight: var(--qmh-weight-strong);
		}

		.file:disabled {
			color: var(--qmh-ink-meta);
		}
	}

	/* The workspace's body band: the split, taking everything the head leaves. */
	.body {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	/* The split's tracks are the preset's; its gap is not. Studio hides its instruments
	   and spends the screen on the two mounts, so the panes meet at a hairline and run to
	   the viewport's edges: a gap and a frame apiece would draw two cards on a page, which
	   is the playground's job and the opposite of this one.

	   The hairline is the gap, closed to a stroke with the border showing through it,
	   rather than an edge on one of the two panes. A seam drawn on a pane outlives the
	   pane beside it: under the threshold one track shows, and the border that was between
	   the mounts is left against the viewport. A gap has nothing to leave behind, so the
	   seam appears and goes with the second track and studio states no threshold of its
	   own. */
	.panes {
		gap: var(--qmh-border-width);
		background: var(--qmh-border);
		flex: 1 1 0;
	}

	/* A track that may shrink below its content, which is the whole of what a pane owes
	   its surface: the gutter, the scroll container, the tone and the tail are the
	   surface's own (THEMING §"Drop it in"), and the editor takes `.qm-pane` in the markup
	   to say it is mounted in a fixed height rather than a page. */
	.pane {
		min-width: 0;
		min-height: 0;
	}

	/* The editor's room when there is no form to draw, on the ground the editor paints, with
	   the note on the plane its first card would have stood on, at its gutter. */
	.formless {
		block-size: 100%;
		box-sizing: border-box;
		padding: var(--qmh-space-4);
		background: var(--qmh-page);
	}

	.note {
		display: grid;
		gap: var(--qmh-space-2);
	}

	.note p {
		margin: 0;
	}

	.note code {
		font-family: var(--qmh-font-mono);
		font-size: var(--qmh-text-label);
	}

	.note a {
		color: var(--qmh-ink);
	}

	/* Positioned, because the compile failure is laid over this pane. The seam between the
	   two is the split's gap; there is no resizer, a divider that can be dragged being an
	   instrument. It carries its own ground, the preview's desk tone, which the preview
	   paints over: `.panes` lays the seam's colour behind both tracks, so a pane with
	   nothing mounted on it would show that colour across its whole area, and a ground
	   of any other tone would change under the author when the first paint lands. */
	.pane.paint {
		position: relative;
		background: var(--qmh-page);
	}

	/* The failure over the paint rather than above it. The last good paint, where there is
	   one, stays whole underneath: it is what the author was judging, and the only
	   evidence of what the plate did before it stopped compiling. Overlaid rather than stacked, so the
	   keystroke that breaks a plate and the one that fixes it do not resize the surface
	   being judged. Its words start on the edge the sheet under it starts on, the desk's
	   gutter, which is the head's. */
	.stalled {
		position: absolute;
		inset-block-start: 0;
		inset-inline: 0;
		z-index: 1;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--qmh-space) var(--qmh-space-3);
		padding: var(--qmh-space-2) var(--qmh-space-4);
		background: var(--qmh-page);
		border-block-end: var(--qmh-border-width) solid var(--qmh-alert);
	}

	/* The place, in the ink the addresses in the band take: it is the one part of this
	   strip an author acts on. */
	.at {
		color: var(--qmh-ink);
	}

	/* One line of it. The strip is the state and the band below is the list, so a
	   compiler's paragraph truncates here and is read in full there. */
	.what {
		flex: 1 1 auto;
		min-width: 0;
		font-size: var(--qmh-text-label);
		line-height: var(--qmh-leading-tight);
		color: var(--qmh-alert);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* Where the panes were. It takes the same room and the same ground, the tone behind
	   the cards and the sheets, so neither the bands nor the room's tone change when a
	   quill stops opening, and it holds the one sentence that says why.

	   At the top of that room rather than centred in it: the sentence lands where the
	   editor's first card was, which is where the author was already looking, and it
	   stands on one edge with the head that says the state and the band that lists it.
	   Centred, it floated in most of a viewport of empty surface, which is a site's error
	   page and not a workroom mid-fix. */
	.vacant {
		display: grid;
		justify-items: start;
		align-content: start;
		gap: var(--qmh-space-2);
		min-height: 0;
		padding: var(--qmh-space-4);
		background: var(--qmh-page);
	}

	.reason {
		margin: 0;
		max-width: var(--qmh-measure);
		color: var(--qmh-alert);
		overflow-wrap: anywhere;
	}
</style>

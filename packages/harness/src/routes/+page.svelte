<!--
  The front page: the split-pane shell, and the layer's first consumer and its hardest,
  review and collaboration together (svelte/INVARIANTS §"The harness"). Each document
  the route opens stands in a workspace (`createWorkspace`), and the workspace drives both
  surfaces over it:
    • <VisualEditor> (left): the edit surface; commits land on `ws.doc`.
    • <Preview>      (right): a pure view of the session; never mutates it.

  What the workspace does, the route does not: the session's open behind the editor, the
  debounced recompile, the merged diagnostics, the caret bridge both ways, the review
  projection and its map, and the backend trap. The route keeps what is its own around
  them: the engine, the opens, each guarded by a generation so a pick during a pick lands
  the later one and frees what the earlier made, and the teardown, which unmounts the
  surfaces, disposes the workspace and then frees the document. And the bridge's readouts:

    edit ─► ws.editor.onChange ─► the strip's lane
    preview click ─► ws.preview.onPick ─► shown = 1             (reveal, narrow)
    editor caret  ─► ws.editor.onCaretMove ─► the strip's focus
    compile ─► preview.refresh(change) ─► the strip's dirty pages

  Under the preset's threshold the split shows one track and the switch band says
  which, so the bridge's preview→editor hop reveals the editor as well as placing
  the caret in it: a hit that lands in a hidden pane lands nowhere a reader can see.
  Both panes stay mounted either way: the switch is CSS over a state, never an
  `{#if}` that would take the editor's history with it.

  The strip above the panes reads the bridge's outcomes back out (last-hit,
  active-addr, last-focus, last-change, the change lane, and the last recovered
  error), so a round-trip that lands nowhere shows there, as does a failure the
  surfaces recovered from. `inject-diagnostics` stands in for a live render-error
  feed, the host's own diagnostics the workspace merges beside the compile's.

  The readouts and the injector are the harness's, so they stand only under `?stats` and
  `?diagnostics`: the front page is the tool, and a stranger reads neither
  (svelte/INVARIANTS §"The harness").

  A pasted or chosen image lands in `attachments.ts`'s store, which the editor draws from and
  the workspace hands the session, so authoring an image works the way a host's would.

  Beside them is the one lane the canvas paint does not run: `ws.render` writes the
  document in hand out as a file, never a proposal still open, and the strip says what it
  cost or what refused it.

  `?collab=<room>` opens the document as a live session over `localStorage`, so every tab
  on the room edits one document (README §Routes). The room's document is the one the
  workspace stands on, and its teardown leaves the room before the document goes:

    edit ─► live.push(change.op) ─► editor.applyExternal(path)   (a minted island id)
    remote ─► editor.applyCardOps / refresh / applyExternal(path, delta) ─► ws.wrote()

  Which quill is a control, since the answer changes what both surfaces are: picking
  tears the shell down and stands it back up. `examples` is whether an open stands on the quill's example
  document rather than its seed, said in the URL as `?examples=off` where it does not.
  The seed variants are query flags with no chrome, read once per open, for the branches
  a quill on disk reaches none of (README §Routes).

  `?review` stands another writer's answer over the opened document (`reviewer.ts`): the list
  `proposalsBetween` makes of it, set once as `review` and left set. While items are open the
  workspace paints their projection, and the document stays as it is.

    seed ─► answer on a copy ─► proposalsBetween(quill, doc, copy) ─► review = items
    onReviewDrawn ─► the bar's count, and ws.editor.onReviewDrawn
    bar ─► answerReview('all', …) ─► onReview per item, the list untouched
    ⌘Z ─► the newest answers taken back ─► onReview reopen
    the answer card, the review keys ─► the editor's own, on the current item
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type {
		ChangeSet,
		Diagnostic,
		Document,
		Engine,
		FontFace,
		Quill,
		WorkerEngine
	} from '@quillmark/wasm';
	import type {
		ActiveLeaf,
		CardOp,
		DocPath,
		EditorChange,
		EditorError,
		Landing,
		Place,
		PreviewSession,
		ReviewDrawn,
		ReviewItem,
		ReviewProjection,
		Workspace,
		WorkspaceEngine,
		WorkspacePreview
	} from '@quillmark/svelte';
	import { patchEditorExt, Preview } from '@quillmark/svelte';
	import type { Delta, RemoteChange, Session } from '@quillmark/collab';
	import { LABELS as fontLabels, loadSuite } from '@quillmark/fonts';
	import { DEFAULT_FIXTURE, fixtureNames, fixtureQuill } from './fixture';
	import { bodyGhostByKind } from './body-ghost';
	import { seedReview } from './reviewer';
	import { memoryStore } from './attachments';
	import Mark from './Mark.svelte';

	type VisualEditorComponent = typeof import('@quillmark/svelte').VisualEditor;
	type Surfaces = typeof import('@quillmark/svelte');

	/** What an open made: the document, how to free it, and what stands beside it. */
	interface Opened {
		/** The quill it opened on, which a room may have named in the picked one's place. */
		name: string;
		/** Borrowed from the quiver, which holds it for the page. */
		quill: Quill;
		doc: Document;
		from: 'example' | 'seed';
		room?: { name: string; session: Session };
		review?: ReviewItem[];
		/** Frees the document, leaving its room first where it has one. */
		free(): void;
	}

	let VisualEditor = $state<VisualEditorComponent | undefined>();
	/** The page's images, which outlive a pick as the page's documents do not. */
	const images = memoryStore();
	let surfaces: Surfaces | undefined;

	let ws = $state.raw<Workspace<PreviewSession> | undefined>();
	let now = $state.raw<Workspace<PreviewSession>['state'] | undefined>();
	// The open whose workspace is on screen, which the teardown frees.
	let held: { ws: Workspace<PreviewSession>; opened: Opened } | undefined;
	// Which open is in force. One that lands after a later one started frees what it made
	// and assigns nothing, so a pick during a pick leaves no document behind.
	let generation = 0;
	// Whether the reader has written to the open document. The page keeps no document past
	// its open, so an open over one and a reload are each asked for first; a room's document
	// is its save, which loses nothing.
	let edited = false;
	const unsaved = (): boolean => edited && !live;
	const discards = (): boolean =>
		!unsaved() || window.confirm('Discard your edits to this document?');
	// Whether an open is in flight, and what the last one that failed said.
	let opening = $state(true);
	let failed = $state<string | undefined>();

	// Built once over the suite, as an app's is; a suite that never lands is dropped so the
	// next open asks again, and the workspace's open says why there is no paint.
	let engine: Promise<Engine | WorkerEngine> | undefined;
	function engineOf(core: Promise<unknown>): Promise<Engine | WorkerEngine> {
		const inWorker = new URLSearchParams(window.location.search).has('worker');
		const built = (engine ??= Promise.all([core, loadSuite(), import('@quillmark/wasm')]).then(
			([, fonts, wasm]) => new (inWorker ? wasm.WorkerEngine : wasm.Engine)({ fonts })
		));
		built.catch(() => {
			if (engine === built) engine = undefined;
		});
		return built;
	}

	// Which quill the shell is over, and every one the served quiver holds — the pack's
	// call rather than this route's.
	let fixtures = $state<string[]>([]);
	let fixture = $state(DEFAULT_FIXTURE);

	// The faces the suite offers the editor's picker.
	let fonts = $state<FontFace[]>([]);

	// Surface handles the workspace and the route's own controls reach.
	let editorRef:
		| {
				setCaret(at: Landing): Promise<void>;
				undo(): void;
				redo(): void;
				applyExternal(field: DocPath, delta?: Delta): void;
				refresh(): void;
				applyCardOps(ops: readonly CardOp[]): void;
				revealReview(id: string, opts?: { focus?: boolean }): Promise<boolean>;
				answerReview(ids: readonly string[] | 'all', action: 'accept' | 'dismiss'): string[];
				stepReview(dir: 1 | -1, opts?: { focus?: boolean }): Promise<string | undefined>;
				projectReview(target: Document): ReviewProjection;
		  }
		| undefined = $state();
	let previewRef: ReturnType<typeof Preview> | undefined = $state();

	// The preview as the workspace reaches it, the strip reading each compile's change on the
	// way through.
	const previewHop = (): WorkspacePreview | undefined =>
		previewRef && {
			refresh: (change) => {
				lastChange = change;
				previewRef?.refresh(change);
			},
			followEdit: (at) => previewRef?.followEdit(at),
			markField: (field) => previewRef?.markField(field)
		};

	// The list `?review` hands the editor, and the item the editor says is under the reader's
	// attention.
	let reviewItems = $state<ReviewItem[] | undefined>();
	let reviewFocus = $state('none');
	// What the head's two arrows draw by.
	let history = $state({ canUndo: false, canRedo: false });
	// What the editor draws of the list: the bar counts and walks this, not the list itself, so
	// its count and the page agree.
	let reviewDrawn = $state<ReviewDrawn | undefined>();

	// The live session under `?collab=`, and what the strip says of it.
	let live: Session | undefined;
	let room = $state('none');

	// Which of the split's two tracks is showing. It is read only under the preset's
	// threshold, where one shows at a time; above it the attribute is inert and the
	// switch band is not drawn, so the route holds one number at every width rather
	// than a viewport in JS beside the one the stylesheet already has.
	let shown = $state<1 | 2>(1);

	// Whether the readouts stand where a finger drives. An attribute rather than a branch,
	// so the stylesheet owns which pointer that is and the markup holds no second one.
	let stats = $state(false);
	let diagnostics = $state(false);

	// The render-error stand-in, merged into the editor's diagnostics at each compile.
	let injected = $state<Diagnostic[]>([]);

	// Bridge observability: what the strip reads.
	let lastHit = $state<Landing | undefined>();
	let activeAddr = $state('none');
	let lastFocus = $state('none');
	let lastChange = $state<ChangeSet | undefined>();
	let lastChangeSource = $state('none');
	let lastError = $state('none');
	let lastEmit = $state('none');
	let lastOpened = $state('none');

	// Whether an open stands on the quill's example. Read off the URL once and written back to it, so a link
	// reproduces the page it was copied from.
	let examples = $state(true);

	// Every readout above names something in the document that is going, and the
	// injected stand-in names a field the next quill need not have.
	function resetBridge(): void {
		lastHit = undefined;
		activeAddr = 'none';
		lastFocus = 'none';
		lastChange = undefined;
		lastChangeSource = 'none';
		lastError = 'none';
		lastEmit = 'none';
		lastOpened = 'none';
		injected = [];
	}

	/**
	 * The surfaces come down before their handles do: dropping the workspace unmounts them,
	 * the dispose awaits that turn before it frees the session, and the document goes last.
	 */
	async function teardown(): Promise<void> {
		const was = held;
		held = undefined;
		ws = undefined;
		now = undefined;
		live = undefined;
		room = 'none';
		reviewItems = undefined;
		reviewDrawn = undefined;
		reviewFocus = 'none';
		history = { canUndo: false, canRedo: false };
		fonts = [];
		editorRef = undefined;
		previewRef = undefined;
		resetBridge();
		if (!was) return;
		await was.ws.dispose(tick);
		was.opened.free();
	}

	/**
	 * The document an open of `name` lands: the quill's example where `examples` holds and it
	 * ships one, else its seed, with the seed variants the URL asks for, or a room's document
	 * once it has one, under the quill it names. `undefined`, with what it made freed, where a
	 * later open started meanwhile.
	 */
	async function load(name: string, mine: number): Promise<Opened | undefined> {
		const params = new URLSearchParams(window.location.search);
		const quill = await fixtureQuill(name);
		if (mine !== generation) return undefined;
		const example = examples ? quill.exampleDocument() : undefined;
		const doc = example ?? quill.seedDocument();
		const from = example ? 'example' : 'seed';
		let handed = false;
		try {
			// The seed variants. `?foreign` holds a card whose kind the schema cannot
			// project: `doc.unchecked.insertCard` is schema-agnostic where the Quill-bound
			// writer would reject it, and the engine renders past it with a warning, so the
			// seed reaches the recovery shell over a preview that leaves the card out.
			// `?tips` seeds the guidance channel a quill or consumer supplies
			// (`$ext`, not schema), through `patchEditorExt`, so a consumer seeding one key
			// does not replace the map.
			if (params.has('foreign')) {
				doc.unchecked.insertCard({ kind: 'legacy_kind', body: 'Trapped legacy body.' });
			}
			if (params.has('tips')) {
				const { DOCUMENT_CARD_ADDR } = await import('@quillmark/wasm');
				patchEditorExt(doc, DOCUMENT_CARD_ADDR, {
					tips: [
						'Press **Tab** to move on.',
						'Run `npm run dev` for the harness.',
						'Last one — dismissing clears the channel.'
					]
				});
			}
			if (mine !== generation) return undefined;
			// A room's save is its document once it has one, under the quill it names; this
			// open's document is what an empty room starts from.
			const roomName = params.get('collab');
			if (!roomName) {
				// A room's document is every tab's, and the items are this page's alone.
				const review = params.has('review') ? seedReview(doc, quill).items : undefined;
				handed = true;
				return { name, quill, doc, from, review, free: () => doc.free() };
			}
			const { joinSession, localLog, QuillMismatch } = await import('@quillmark/collab');
			let session: Session;
			try {
				session = await joinSession({
					log: localLog({ room: roomName }),
					quill,
					initial: () => doc.clone(),
					onRemote: (change) => handleRemote(session, change),
					onError: (e) => (lastError = `collab: ${e instanceof Error ? e.message : String(e)}`),
					onEnded: (lost) => {
						if (lost) lastError = 'collab: the session ended before the last edit reached it';
						if (live === session) void open(fixture);
					}
				});
			} catch (e) {
				const named = e instanceof QuillMismatch ? e.quillRef.split('@')[0] : undefined;
				if (!named || named === name || !fixtures.includes(named)) throw e;
				return load(named, mine);
			}
			const opened: Opened = {
				name,
				quill,
				doc: session.doc,
				from,
				room: { name: roomName, session },
				free: () => void session.leave().finally(() => session.doc.free())
			};
			if (mine === generation) return opened;
			opened.free();
			return undefined;
		} finally {
			if (!handed) doc.free();
		}
	}

	/**
	 * Tear the shell down and stand it back up over `name`, so one session is live at a time:
	 * the editor lands over the document as soon as it does, and the workspace opens the
	 * session behind it.
	 */
	async function open(name: string): Promise<void> {
		const mine = ++generation;
		opening = true;
		failed = undefined;
		edited = false;
		await teardown();
		const at = surfaces;
		if (!at || mine !== generation) return;
		try {
			const opened = await load(name, mine);
			if (!opened || mine !== generation) return;
			const next = at.createWorkspace<PreviewSession>({
				engine: engineOf(at.init()),
				quill: opened.quill,
				doc: opened.doc,
				editor: () => editorRef,
				preview: previewHop,
				diagnostics: () => injected,
				attachments: images,
				onState: (state) => {
					if (ws === next) now = state;
				}
			});
			held = { ws: next, opened };
			ws = next;
			now = next.state;
			live = opened.room?.session;
			room = opened.room ? `${opened.room.name} · ${opened.room.session.epoch}` : 'none';
			reviewItems = opened.review;
			fixture = opened.name;
			lastOpened = opened.from;
			// Behind the editor, as the session is: listing the faces loads the render build. A
			// refused library refuses the session's open too, whose band says why.
			void engineOf(at.init())
				.then((built) => built.fontFaces(next.quill))
				.then(
					(faces) => {
						if (ws === next) fonts = faces;
					},
					() => {}
				);
		} catch (e) {
			if (mine === generation) failed = e instanceof Error ? e.message : String(e);
		} finally {
			if (mine === generation) opening = false;
		}
	}

	// ── Bridge: preview → editor ────────────────────────────────────────────────
	// The caret and the reveal together: under the threshold the editor is the track
	// that is not showing, and a caret placed in it is a round-trip the reader cannot
	// see land. Above it the write is a no-op the stylesheet ignores.
	//
	// The reveal needs no flush of its own, which is what makes the tab hop ordinary:
	// `setCaret` already waits one out before it lands (a collapsed group is `inert` and
	// swallows a focus, the same way a hidden track would), and the track's `display`
	// moves in that same flush.
	function handlePick(at: Landing): void {
		lastHit = at;
		shown = 1;
		ws?.preview.onPick(at);
	}

	// ── Bridge: editor → preview ────────────────────────────────────────────────
	function handleActiveLeaf(active?: ActiveLeaf): void {
		ws?.editor.onActiveLeafChange(active);
		activeAddr = JSON.stringify(active);
	}
	function handleCaretMove(at: Place): void {
		ws?.editor.onCaretMove(at);
		lastFocus = JSON.stringify(at);
	}
	function handleChange(change: EditorChange): void {
		lastChangeSource = change.source;
		edited = true;
		if (live) {
			const doc = live.doc;
			for (const addr of live.push(change.op)) editorRef?.applyExternal(doc.pathFor(addr));
		}
		ws?.editor.onChange(change);
	}
	// Another tab's edit, already in the document: the editor re-reads what it moved, and the
	// workspace hears the document was written.
	function handleRemote(session: Session, change: RemoteChange): void {
		if (live !== session) return;
		const doc = session.doc;
		if (change.cards.length) editorRef?.applyCardOps(change.cards);
		if (change.fields.length) editorRef?.refresh();
		for (const { addr, delta } of change.content)
			editorRef?.applyExternal(doc.pathFor(addr), delta);
		lastChangeSource = 'remote';
		ws?.wrote();
	}
	// The review bar, built from the public verbs alone: the reference a host copies. It is the
	// two steps between changes, the current one's place among the open ones, and the two
	// answers to the whole list, and stands only while a change is open. A step moves neither
	// the focus nor the caret, so a phone's keyboard stays where it was. The
	// list stays set once every change is answered, so ⌘Z has an item to draw again. Accept all
	// passes over a change that meets the reader's own writing, so with only those open it would
	// do nothing. The buttons keep the focus where it was, so ⌘Z in the editor takes a batch back.
	function answerAll(action: 'accept' | 'dismiss'): void {
		editorRef?.answerReview('all', action);
	}
	/** On a phone the change is in the editor's pane, so that is the one shown. */
	function step(way: 'undo' | 'redo'): void {
		shown = 1;
		editorRef?.[way]();
	}
	function handleError(err: EditorError): void {
		lastError = `${err.code}: ${err.message}`;
	}

	// The render lane, which the preview's canvas paint does not run: a page that paints
	// can still fail to emit, and the file is where that shows. The file is the
	// page the preview shows, a pending edit compiled first and every open proposal taken.
	//
	// The outcome is read back out on the strip like every other hop, since a harness that
	// hands over a file and says nothing about it is one instrument short.
	async function download(format: 'pdf' | 'docx'): Promise<void> {
		const at = ws;
		if (!at) return;
		try {
			const started = performance.now();
			const artifact = await at.render(format);
			const elapsedMs = performance.now() - started;
			if (!artifact)
				throw new Error(at.state.refused[0]?.message ?? 'the document does not compile');
			// `BlobPart` takes an `ArrayBuffer`-backed view; wasm output is one. The anchor is in
			// the page for the click, and it and the URL go a task later, since the browser may
			// read the file after `click` returns.
			const url = URL.createObjectURL(
				new Blob([artifact.bytes as BlobPart], { type: artifact.mimeType })
			);
			const a = document.createElement('a');
			a.href = url;
			a.download = `${fixture}.${format}`;
			document.body.append(a);
			a.click();
			setTimeout(() => {
				a.remove();
				URL.revokeObjectURL(url);
			});
			lastEmit = `${artifact.bytes.length} B in ${Math.round(elapsedMs)} ms`;
		} catch (e) {
			lastEmit = `failed: ${e instanceof Error ? e.message : String(e)}`;
		}
	}

	// The head's verbs, a menu under the threshold, and the formats past the PDF under its
	// caret. A verb run from either closes it first: the download is the answer, and the menu
	// left open would cover what it changed.
	let menu = $state<HTMLElement | undefined>();
	let formats = $state<HTMLElement | undefined>();
	const LABEL = { pdf: 'PDF', docx: 'Word' } as const;
	const TESTID = { pdf: 'download-doc', docx: 'download-word' } as const;
	const outs = $derived(
		(['pdf', 'docx'] as const).filter((format) => now?.formats.includes(format))
	);

	function act(verb: () => unknown): void {
		if (formats?.matches(':popover-open')) formats.hidePopover();
		if (menu?.matches(':popover-open')) menu.hidePopover();
		void verb();
	}

	function opened(event: ToggleEvent): void {
		if (event.newState === 'open')
			menu?.querySelector<HTMLElement>('button:not(:disabled), a')?.focus();
	}

	function placeFormats(event: ToggleEvent): void {
		if (event.newState !== 'open' || !formats) return;
		const at = (event.target as HTMLElement).previousElementSibling?.getBoundingClientRect();
		if (!at) return;
		formats.style.insetBlockStart = `${at.bottom}px`;
		formats.style.insetInlineEnd = `${window.innerWidth - at.right}px`;
	}

	// A toggle, not a trip: the stand-in is merged at every compile, so a one-way press
	// would pin it to `document.title` for the life of the open.
	function toggleDiagnostics(): void {
		injected = injected.length
			? []
			: [
					{
						severity: 'error',
						message: 'External test error on title',
						path: 'document.title'
					}
				];
		ws?.wrote(true);
	}

	// Either way the open starts over: an example is a whole document, and a written one
	// is an answer like any other.
	async function toggleExamples(): Promise<void> {
		if (!discards()) return;
		examples = !examples;
		const url = new URL(window.location.href);
		if (examples) url.searchParams.delete('examples');
		else url.searchParams.set('examples', 'off');
		await goto(url, { shallow: true, replace: true, state: page.state });
		return open(fixture);
	}

	// The URL names the quill, so a reload or a copied link opens the one on screen. The
	// picker is put back where the reader keeps their edits, the select having moved already.
	async function pick(picker: HTMLSelectElement): Promise<void> {
		const name = picker.value;
		if (!discards()) {
			picker.value = fixture;
			return;
		}
		fixture = name;
		const url = new URL(window.location.href);
		if (name === DEFAULT_FIXTURE) url.searchParams.delete('quill');
		else url.searchParams.set('quill', name);
		await goto(url, { shallow: true, replace: true, state: page.state });
		return open(name);
	}

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		examples = params.get('examples') !== 'off';
		// Chrome rather than a seed, so it rides no document and outlives a pick.
		stats = params.has('stats');
		diagnostics = params.has('diagnostics');
		const mine = generation;
		(async () => {
			// Dynamic: VisualEditor's ProseMirror stack is the route's heaviest payload and
			// nothing before paint needs it. The font suite downloads beside the render build,
			// as an app's does, and only the engine waits on it. The core instantiates before the
			// first open, whose seed variants and review read it.
			try {
				const loaded = await import('@quillmark/svelte');
				[fixtures] = await Promise.all([fixtureNames(), loaded.init()]);
				if (mine !== generation) return;
				const asked = params.get('quill');
				if (asked !== null && fixtures.includes(asked)) fixture = asked;
				surfaces = loaded;
				VisualEditor = loaded.VisualEditor;
			} catch (e) {
				failed = e instanceof Error ? e.message : String(e);
				opening = false;
				return;
			}
			await open(fixture);
		})();
		return () => {
			// Bumped rather than flagged: it is the same guard an open in flight already
			// reads, so an unmount mid-open frees what that open made and lands nothing.
			generation++;
			void teardown();
		};
	});
</script>

<!-- A reload rejoins from the save, so the save goes before the page does; with no save
     to rejoin from, the browser asks before it drops the reader's edits. -->
<svelte:window
	onpagehide={() => void live?.save()}
	onbeforeunload={(e) => {
		if (unsaved()) e.preventDefault();
	}}
/>

<svelte:head><title>Quillmark harness</title></svelte:head>

<header class="qm-bar qm-head head">
	<Mark />
	<!-- The quill is the head's title: offered where there is more than one, printed where
	     there is not, since an axis holding one value is not a choice. -->
	{#if fixtures.length > 1}
		<label class="pick">
			<span class="unseen">quill</span>
			<select
				class="qm-control qm-pick"
				data-testid="pick-quill"
				disabled={opening}
				value={fixture}
				onchange={(e) => pick(e.currentTarget)}
			>
				{#each fixtures as name (name)}
					<option value={name}>{name}</option>
				{/each}
			</select>
		</label>
	{:else if fixtures.length === 1}
		<span class="pick only" data-testid="pick-quill">{fixture}</span>
	{:else}
		<span class="pick"></span>
	{/if}
	<!-- The boundary's phase, and only while it is one: an open session says the rest by
	     painting the page. -->
	<span class="state">
		{#if opening}
			<span data-testid="status" class="qm-status">Opening…</span>
		{:else if failed}
			<span data-testid="status" class="qm-status qm-status-error">Error: {failed}</span>
		{:else if now && !now.session && now.status === 'refused'}
			<span data-testid="refused" class="qm-status qm-status-error"
				>Refused: {now.refused[0]?.message}</span
			>
		{/if}
	</span>
	{#if ws && now}
		<!-- A press leaves the focus, and a phone's keyboard, where it was. -->
		<div class="history" role="group" aria-label="History">
			<button
				class="qm-icon"
				type="button"
				aria-label="Undo"
				title="Undo"
				aria-keyshortcuts="Meta+Z Control+Z"
				data-testid="undo"
				disabled={!history.canUndo}
				onpointerdown={(e) => e.preventDefault()}
				onmousedown={(e) => e.preventDefault()}
				onclick={() => step('undo')}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"
					><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg
				>
			</button>
			<button
				class="qm-icon"
				type="button"
				aria-label="Redo"
				title="Redo"
				aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z"
				data-testid="redo"
				disabled={!history.canRedo}
				onpointerdown={(e) => e.preventDefault()}
				onmousedown={(e) => e.preventDefault()}
				onclick={() => step('redo')}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"
					><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg
				>
			</button>
		</div>
		<!-- Drawn only under the preset's threshold, where the split shows one track. One
		     switch rather than two segments: a tap anywhere flips the pane. -->
		<div class="qm-switch">
			<button
				class="qm-flip"
				type="button"
				role="switch"
				aria-label="Preview"
				aria-checked={shown === 2}
				title={shown === 2 ? 'Show the editor' : 'Show the preview'}
				data-testid="show-preview"
				onclick={() => (shown = shown === 2 ? 1 : 2)}
			>
				<span class="qm-flip-thumb" aria-hidden="true"></span>
				<span class="qm-flip-cell" aria-hidden="true">
					<svg viewBox="0 0 24 24"
						><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" /><path d="M14.5 5.5l3 3" /></svg
					>
				</span>
				<span class="qm-flip-cell" aria-hidden="true">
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
	<button
		class="qm-icon qm-more"
		type="button"
		popovertarget="verbs"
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
	<div class="qm-menu" id="verbs" popover="auto" bind:this={menu} ontoggle={opened}>
		<button
			class="qm-control"
			type="button"
			data-testid="examples"
			disabled={opening}
			aria-pressed={examples}
			onclick={() => act(toggleExamples)}>Examples</button
		>
		<!-- The document out as the file a reader keeps, in the formats the backend writes:
		     the first is the one filled button, and the rest are under its caret. -->
		{#if outs.length}
			{@const [first, ...rest] = outs}
			<div class={['download', { 'qm-pair': rest.length }]}>
				<button
					class="qm-control qm-lead"
					type="button"
					data-testid={TESTID[first]}
					disabled={opening || !now?.session}
					onclick={() => act(() => download(first))}>Download {LABEL[first]}</button
				>
				{#if rest.length}
					<button
						class="qm-control qm-lead qm-caret"
						type="button"
						popovertarget="formats"
						aria-label="More formats"
						data-testid="formats"
						disabled={opening || !now?.session}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
					</button>
					<div
						class="qm-dropdown"
						id="formats"
						popover="auto"
						bind:this={formats}
						ontoggle={placeFormats}
					>
						{#each rest as format (format)}
							<button
								class="qm-control"
								type="button"
								data-testid={TESTID[format]}
								disabled={opening || !now?.session}
								onclick={() => act(() => download(format))}>Download {LABEL[format]}</button
							>
						{/each}
					</div>
				{/if}
			</div>
		{/if}
		<!-- The site past the tool: the docs, the source, and the app this is the bare
		     framework of. -->
		<nav class="links" aria-label="Quillmark">
			<a href="https://quillmark.dev/app/" title="Run your own with quillmark serve">Self-host</a>
			<a href="https://quillmark.dev/">Docs</a>
			<a href="https://github.com/birdorbs/quillmark">GitHub</a>
		</nav>
	</div>
</header>

<main class="body">
	<!-- The harness, under its flags: the bridge read back out (`?stats`), the review bar
	     (`?review`) and the diagnostics stand-in (`?diagnostics`). Each hop's last outcome,
	     so a round-trip that lands nowhere shows here. A row of labelled readouts and no
	     plate: the label and readout runs already say this is chrome. -->
	{#if fixtures.length > 0}
		<div class="pg-width strip" data-stats={stats ? '' : undefined}>
			<span class="stat"
				><span class="qm-label">active</span>
				<span class="qm-readout" data-testid="active-addr">{activeAddr}</span></span
			>
			<span class="stat"
				><span class="qm-label">hit</span>
				<span class="qm-readout" data-testid="last-hit"
					>{lastHit ? JSON.stringify({ field: lastHit.field, pos: lastHit.pos }) : 'none'}</span
				></span
			>
			<span class="stat"
				><span class="qm-label">focus→preview</span>
				<span class="qm-readout" data-testid="last-focus">{lastFocus}</span></span
			>
			<span class="stat"
				><span class="qm-label">dirty pages</span>
				<span class="qm-readout" data-testid="last-change"
					>{lastChange ? JSON.stringify(lastChange.dirtyPages) : 'none'}</span
				></span
			>
			<span class="stat"
				><span class="qm-label">lane</span>
				<span class="qm-readout" data-testid="last-change-source">{lastChangeSource}</span></span
			>
			<span class="stat"
				><span class="qm-label">emit</span>
				<span
					class={['qm-readout', { alert: lastEmit.startsWith('failed') }]}
					data-testid="last-emit">{lastEmit}</span
				></span
			>
			<span class="stat"
				><span class="qm-label">doc</span>
				<span class="qm-readout" data-testid="last-opened">{lastOpened}</span></span
			>
			{#if room !== 'none'}
				<span class="stat"
					><span class="qm-label">room</span>
					<span class="qm-readout" data-testid="room">{room}</span></span
				>
			{/if}
			{#if reviewItems}
				<span class="stat"
					><span class="qm-label">review</span>
					<span class="qm-readout" data-testid="review-focus"
						>{reviewFocus} · {reviewDrawn?.open.length ?? 0} open</span
					></span
				>
				{#if reviewDrawn?.undrawn.length}
					<span class="stat"
						><span class="qm-label">undrawn</span>
						<span class="qm-readout" data-testid="review-undrawn"
							>{reviewDrawn.undrawn.map(({ id, reason }) => `${id} (${reason})`).join(', ')}</span
						></span
					>
				{/if}
			{/if}
			<span class="stat"
				><span class="qm-label">error</span>
				<!-- The one reading on the strip that is a failure rather than a fact, so it
					     is the one that takes colour when it holds one. -->
				<span class={['qm-readout', { alert: lastError !== 'none' }]} data-testid="last-error"
					>{lastError}</span
				></span
			>
			<span class="strip-actions">
				{#if reviewItems && !opening && reviewDrawn?.open.length}
					{@const open = reviewDrawn.open}
					{@const at = open.indexOf(reviewFocus) + 1}
					<span class="review-bar" role="group" aria-label="Review">
						<button
							class="qm-icon"
							type="button"
							aria-label="Previous change"
							title="Previous change"
							data-testid="review-previous"
							disabled={open.length < 2}
							onpointerdown={(e) => e.preventDefault()}
							onmousedown={(e) => e.preventDefault()}
							onclick={() => void editorRef?.stepReview(-1, { focus: false })}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
						</button>
						<button
							class="qm-icon"
							type="button"
							aria-label="Next change"
							title="Next change"
							data-testid="review-next"
							disabled={open.length < 2}
							onpointerdown={(e) => e.preventDefault()}
							onmousedown={(e) => e.preventDefault()}
							onclick={() => void editorRef?.stepReview(1, { focus: false })}
						>
							<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
						</button>
						<span class="review-count" data-testid="review-count"
							>{at
								? `${at} of ${open.length}`
								: `${open.length} ${open.length === 1 ? 'change' : 'changes'}`}</span
						>
						<button
							class="review-all"
							type="button"
							data-testid="review-reject-all"
							onmousedown={(e) => e.preventDefault()}
							onclick={() => answerAll('dismiss')}>Reject all</button
						>
						<button
							class="review-all accept"
							type="button"
							data-testid="review-accept-all"
							disabled={open.every((id) => reviewDrawn?.outdated.includes(id))}
							onmousedown={(e) => e.preventDefault()}
							onclick={() => answerAll('accept')}>Accept all</button
						>
					</span>
				{/if}
				{#if diagnostics}
					<button
						class="qm-control"
						type="button"
						data-testid="inject-diagnostics"
						disabled={opening}
						aria-pressed={injected.length > 0}
						onclick={toggleDiagnostics}
						>{injected.length ? 'Clear diagnostics' : 'Inject diagnostics'}</button
					>
				{/if}
			</span>
		</div>
	{/if}

	{#if ws && now}
		{#key ws}
			<div class="qm-split qm-seam shell" data-qm-show={shown}>
				<section aria-label="Visual editor">
					{#if VisualEditor}
						<VisualEditor
							class="qm-pane"
							bind:this={editorRef}
							doc={ws.doc}
							quill={ws.quill}
							onActiveLeafChange={handleActiveLeaf}
							onFocusLeave={ws.editor.onFocusLeave}
							onCaretMove={handleCaretMove}
							onChange={handleChange}
							onHistory={(can) => (history = can)}
							onError={handleError}
							diagnostics={now.diagnostics}
							review={reviewItems}
							onReviewFocus={(id) => {
								reviewFocus = id ?? 'none';
							}}
							onReviewDrawn={(drawn) => {
								reviewDrawn = drawn;
								ws?.editor.onReviewDrawn(drawn);
							}}
							{fonts}
							{fontLabels}
							attachments={images}
							strings={{ bodyPlaceholder: bodyGhostByKind(ws.quill.schema) }}
						/>
					{/if}
				</section>
				<section class="paint" aria-label="Live preview">
					{#if now.session}
						<Preview
							bind:this={previewRef}
							session={now.session}
							onPick={handlePick}
							onError={ws.preview.onError}
						/>
					{:else if now.status !== 'refused'}
						<p data-testid="preview-status" class="qm-status loading">Loading the preview…</p>
					{/if}
				</section>
			</div>
		{/key}
	{/if}
</main>

<style>
	/* The head is the preset's (`.qm-head`), as the app's is: the mark where the app stands its
	   site, the quill picker as the title, the phase off the end of the line, then the switch,
	   and the verbs as a row or under the ⋮. What is here is how the harness's parts sit in
	   it. A rule after the mark parts the site from the form, as a crumb's separator would. */
	.head > :global(.home) {
		padding-inline-end: var(--qmh-space-4);
		border-inline-end: var(--qmh-border-width) solid var(--qmh-border);
	}

	.pick {
		display: flex;
		align-items: center;
		flex: 0 1 auto;
		min-width: 0;
		white-space: nowrap;
	}

	.only {
		min-block-size: var(--qmh-control);
		padding-inline: var(--qmh-space-2);
		font-weight: var(--qmh-weight-mid);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.state {
		display: flex;
		flex: 1 1 auto;
		justify-content: flex-end;
		min-width: 0;
	}

	.state .qm-status {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.history {
		display: flex;
		flex: none;
	}
	.download {
		display: flex;
	}

	/* The site's links read off the end of the verbs, parted from them by a rule. */
	.links {
		display: flex;
		align-items: center;
		gap: var(--qmh-space-4);
		margin-inline-start: var(--qmh-space-2);
		padding-inline-start: var(--qmh-space-4);
		border-inline-start: var(--qmh-border-width) solid var(--qmh-border);
	}

	/* Named for a screen reader and drawn for nobody. */
	.unseen {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* Narrow, as the preset's threshold is: the mark, the quill as the title, the arrows, the
	   switch and the ⋮ on one row, and the phase on a line of its own under it, which is rare and says
	   news. The links are rows of the menu under the verbs. */
	@media (width < 50rem), (height < 30rem) {
		.head {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto auto auto;
		}

		.head > :global(.home) {
			padding-inline-end: 0;
			border-inline-end: 0;
		}

		.only {
			min-block-size: var(--qmh-tap);
			font-size: var(--qmh-text-title);
			font-weight: var(--qmh-weight-strong);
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

		.download {
			display: contents;
		}

		.links {
			flex-direction: column;
			align-items: stretch;
			gap: 0;
			margin: var(--qmh-space) 0 0;
			padding: var(--qmh-space) 0 0;
			border-inline-start: 0;
			border-block-start: var(--qmh-border-width) solid var(--qmh-border);
		}
	}

	/* The workspace's body band: the harness strip where a flag stands it up, and the split
	   taking everything else. */
	.body {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	.strip {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--qmh-space-2) var(--qmh-space-4);
		padding-block: var(--qmh-space-2);
		border-block-end: var(--qmh-border-width) solid var(--qmh-border);
	}

	/* A label sits a word-space from what it names, so every name on the strip is the same
	   distance from its value. */
	.stat {
		display: flex;
		align-items: baseline;
		gap: var(--qmh-space);
		min-width: 0;
	}

	.stat .qm-readout {
		color: var(--qmh-ink-meta);
	}

	.stat .qm-readout.alert {
		color: var(--qmh-alert);
	}

	/* Wraps, because nothing on this route scrolls: what runs past the edge of a pinned,
	   clipped workspace is reachable by nothing. */
	.strip-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--qmh-space-2);
		margin-inline-start: auto;
	}

	/* The readouts are the harness's: `?stats` stands them up, and a strip with neither
	   readouts nor a flagged control is not drawn. */
	.strip:not([data-stats]) .stat {
		display: none;
	}

	.strip:not([data-stats]):not(:has(.strip-actions > *)) {
		display: none;
	}

	.strip:not([data-stats]) .strip-actions {
		margin-inline-start: 0;
	}

	/* A finger gets the controls at a thumb's floor. Keyed on the pointer rather than the
	   width the split switches at, which is the preset's number and not this band's to
	   restate: a control is tapped at every width a finger reaches it. */
	@media (pointer: coarse) {
		.strip-actions .qm-control {
			min-height: var(--qmh-tap);
		}
	}

	/* The review bar is one line from edge to edge: the steps and the place at its start, the
	   two answers to the whole list at its end, each a word with no box of its own. */
	.strip-actions:has(> .review-bar),
	.review-bar {
		flex: 1 1 auto;
	}
	.review-bar {
		display: flex;
		align-items: center;
		gap: var(--qmh-space);
	}
	.review-count {
		margin-inline: var(--qmh-space) auto;
		color: var(--qmh-ink-meta);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.review-all {
		min-block-size: var(--qmh-control);
		padding: 0 var(--qmh-space-2);
		border: 0;
		border-radius: var(--qmh-radius);
		background: none;
		font: inherit;
		font-weight: 500;
		color: var(--qmh-ink-meta);
		white-space: nowrap;
		cursor: pointer;
	}
	.review-all.accept {
		color: var(--qm-accent);
	}
	.review-all:hover:not(:disabled) {
		background: var(--qmh-surface-hover);
	}
	.review-all:disabled {
		opacity: 0.3;
		cursor: default;
	}

	/* The split's tracks, the seam they meet at and the width it shows one track at are the
	   preset's (THEMING §"The shell"). What is left here is the split's pull on the height
	   under the head and the strip, which is all of it. */
	.shell {
		flex: 1 1 0;
	}

	/* The preview's pane is positioned for the surface's out-of-flow parts, and clips them,
	   which is the part of a frame a seam keeps. */
	.paint {
		position: relative;
		overflow: hidden;
	}

	.loading {
		padding: var(--qmh-space-4);
	}
</style>

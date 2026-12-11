<!--
  The front page: the split-pane shell, and the layer's first consumer and its hardest,
  review and collaboration together (svelte/INVARIANTS §"The playground"). Each document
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
  (svelte/INVARIANTS §"The playground").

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
  `proposalsBetween` makes of it, set once as `review` and cleared once, on Keep. While items
  are open the workspace paints their projection, and the document stays as it is.

    seed ─► answer on a copy ─► proposalsBetween(quill, doc, copy) ─► review = items
    onReviewDrawn ─► the bar's count, and ws.editor.onReviewDrawn
    bar ─► stepReview / answerReview('all', …) ─► onReview per item, the list untouched
    Keep ─► review = []
    ⌘Z ─► the newest answers taken back ─► onReview reopen
    the answer card, the review keys ─► the editor's own, on the current item
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { ChangeSet, Diagnostic, Document, Engine, FontFace, Quill } from '@quillmark/wasm';
	import type {
		ActiveLeaf,
		CardOp,
		DocPath,
		EditorChange,
		EditorError,
		Landing,
		Place,
		ReviewDrawn,
		ReviewItem,
		ReviewProjection,
		Workspace,
		WorkspacePreview
	} from '@quillmark/svelte';
	import { patchEditorExt, Preview } from '@quillmark/svelte';
	import type { Delta, RemoteChange, Session } from '@quillmark/collab';
	import { LABELS as fontLabels, loadSuite } from '@quillmark/fonts';
	import { DEFAULT_FIXTURE, fixtureNames, fixtureQuill } from './fixture';
	import { bodyGhostByKind } from './body-ghost';
	import { seedReview } from './reviewer';
	import { memoryStore } from './attachments';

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

	let ws = $state.raw<Workspace | undefined>();
	let now = $state.raw<Workspace['state'] | undefined>();
	// The open whose workspace is on screen, which the teardown frees.
	let held: { ws: Workspace; opened: Opened } | undefined;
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
	let engine: Promise<Engine> | undefined;
	function engineOf(core: Promise<unknown>): Promise<Engine> {
		const built = (engine ??= Promise.all([core, loadSuite(), import('@quillmark/wasm')]).then(
			([, fonts, { Engine }]) => new Engine({ fonts })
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
			focusPosition: (at) => previewRef?.focusPosition(at),
			endFollow: () => previewRef?.endFollow()
		};

	// The list `?review` hands the editor, and the item the editor says is under the reader's
	// attention.
	let reviewItems = $state<ReviewItem[] | undefined>();
	let reviewFocus = $state('none');
	// What the editor draws of the list: the bar counts and walks this, not the list itself, so
	// its count and the page agree.
	let reviewDrawn = $state<ReviewDrawn | undefined>();
	const previewing = $derived(now?.review === 'shown' ? (reviewDrawn?.open.length ?? 0) : 0);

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
				const { MAIN_CARD_ADDR } = await import('@quillmark/wasm');
				patchEditorExt(doc, MAIN_CARD_ADDR, {
					tips: [
						'Press **Tab** to move on.',
						'Run `npm run dev` for the playground.',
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
			const next = at.createWorkspace({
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
	// The review bar, built from the public verbs alone: the reference a host copies.
	function stepReview(dir: 1 | -1): void {
		void editorRef?.stepReview(dir);
	}
	// Its batch buttons keep the focus where it was, so ⌘Z in the editor takes a batch back.
	function answerAll(action: 'accept' | 'dismiss'): void {
		editorRef?.answerReview('all', action);
	}
	function keepAll(): void {
		reviewItems = [];
	}
	function handleError(err: EditorError): void {
		lastError = `${err.code}: ${err.message}`;
	}

	// The render lane, which the preview's canvas paint does not run: a page that paints
	// can still fail to emit, and the file is where that shows. The file is the
	// document in hand, a pending edit compiled first, so an open proposal is never in it.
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

	// A toggle, not a trip: the stand-in is merged at every compile, so a one-way press
	// would pin it to `main.title` for the life of the open.
	function toggleDiagnostics(): void {
		injected = injected.length
			? []
			: [
					{
						severity: 'error',
						message: 'External test error on title',
						path: 'main.title'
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

<svelte:head><title>Quillmark playground</title></svelte:head>

<main class="pg-width page">
	<!-- The boundary's phase, and only while it is one: the route carries no title,
	     since the running head names it, and an open session says the rest by painting
	     the page. So the band is gone at rest and the panes have
	     the room (README §Routes). -->
	{#if opening}
		<p data-testid="status" class="qm-status phase">Opening…</p>
	{:else if failed}
		<p data-testid="status" class="qm-status qm-status-error phase">Error: {failed}</p>
	{:else if now && !now.session && now.status === 'refused'}
		<!-- The paint is what is missing, not the route, so the band names what the engine
		     would not take. -->
		<p data-testid="refused" class="qm-status qm-status-error phase">
			Refused: {now.refused[0]?.message}
		</p>
	{/if}

	<!-- The bridge, read back out: each hop's last outcome, so a round-trip that lands
	     nowhere shows here. A row of labelled readouts and no plate: the label and
	     readout runs already say this is chrome, and a plate spends a fill, a hairline
	     and two rungs of the panes' height saying it again.

	     Drawn from the moment the catalog is known rather than with the panes: the picker
	     at its end is what opens them, and a control that goes while what it asked for
	     loads is one a hand cannot get back to. -->
	{#if fixtures.length > 0}
		<div class="strip" data-stats={stats ? '' : undefined}>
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
				<!-- An axis holding one value is not a choice, so it is printed rather than
				     offered. Native where there is something to pick: a control the
				     platform draws is the one that competes least with the surfaces
				     under it. -->
				{#if fixtures.length > 1}
					<label class="pick">
						<span class="qm-label">quill</span>
						<select
							class="qm-control"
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
				{:else}
					<span class="pick">
						<span class="qm-label">quill</span>
						<span class="qm-readout" data-testid="pick-quill">{fixture}</span>
					</span>
				{/if}
				<!-- The document out as the file a reader keeps. Drawn where the backend writes
				     one, so a quill whose backend emits no PDF stands no control that cannot
				     be pressed. -->
				{#if now?.formats.includes('pdf')}
					<button
						class="qm-control"
						type="button"
						data-testid="download-doc"
						disabled={opening || !now.session}
						onclick={() => download('pdf')}>Download PDF</button
					>
				{/if}
				{#if now?.formats.includes('docx')}
					<button
						class="qm-control"
						type="button"
						data-testid="download-word"
						disabled={opening || !now.session}
						onclick={() => download('docx')}>Download Word</button
					>
				{/if}
				{#if reviewItems}
					{@const none = opening || !reviewDrawn?.open.length}
					<span class="review-bar" role="group" aria-label="Review">
						{#if previewing}
							<span class="qm-readout" data-testid="review-previewing"
								>Previewing {previewing} {previewing === 1 ? 'change' : 'changes'}</span
							>
						{/if}
						<button
							class="qm-control"
							type="button"
							data-testid="review-previous"
							disabled={none}
							onclick={() => stepReview(-1)}>Previous</button
						>
						<button
							class="qm-control"
							type="button"
							data-testid="review-next"
							disabled={none}
							onclick={() => stepReview(1)}>Next</button
						>
						<button
							class="qm-control"
							type="button"
							data-testid="review-accept-all"
							disabled={none}
							onmousedown={(e) => e.preventDefault()}
							onclick={() => answerAll('accept')}>Accept all</button
						>
						<button
							class="qm-control"
							type="button"
							data-testid="review-dismiss-all"
							disabled={none}
							onmousedown={(e) => e.preventDefault()}
							onclick={() => answerAll('dismiss')}>Dismiss all</button
						>
						<button
							class="qm-control"
							type="button"
							data-testid="review-keep"
							disabled={!reviewItems.length || !!reviewDrawn?.open.length}
							onmousedown={(e) => e.preventDefault()}
							onclick={keepAll}>Keep</button
						>
					</span>
				{/if}
				<button
					class="qm-control"
					type="button"
					data-testid="examples"
					disabled={opening}
					aria-pressed={examples}
					onclick={toggleExamples}>Examples</button
				>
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
		<!-- Drawn only under the preset's threshold, where the split shows one track.
		     The pair reads as one choice, so the pressed state is the whole of what
		     says which: `.qm-control` already carries it. -->
		<div class="qm-switch" role="group" aria-label="Visible pane">
			<button
				class="qm-control"
				type="button"
				data-testid="show-editor"
				aria-pressed={shown === 1}
				onclick={() => (shown = 1)}>Editor</button
			>
			<button
				class="qm-control"
				type="button"
				data-testid="show-preview"
				aria-pressed={shown === 2}
				onclick={() => (shown = 2)}>Preview</button
			>
		</div>

		{#key ws}
			<div class="qm-split shell" data-qm-show={shown}>
				<section class="qm-frame" aria-label="Visual editor">
					{#if VisualEditor}
						<VisualEditor
							class="qm-pane"
							bind:this={editorRef}
							doc={ws.doc}
							quill={ws.quill}
							onActiveLeafChange={handleActiveLeaf}
							onCaretMove={handleCaretMove}
							onChange={handleChange}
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
				<section class="qm-frame" aria-label="Live preview">
					{#if now.session}
						<Preview
							bind:this={previewRef}
							session={now.session}
							onPick={handlePick}
							onError={ws.preview.onError}
						/>
					{:else if now.status !== 'refused'}
						<p data-testid="preview-status" class="qm-status phase">Loading the preview…</p>
					{/if}
				</section>
			</div>
		{/key}
	{/if}
</main>

<style>
	/* The page takes what the shell hands it and never scrolls itself, at every width:
	   the panes below own their overflow, so the surfaces stay put while their contents
	   move, and under the threshold the one showing takes the room the two had. */
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--qmh-space-4);
		min-height: 0;
		/* The block gutter is the rung the bands are separated by: what stands between
		   the head's rule and the strip is what stands between the strip and the panes. */
		padding-block: var(--qmh-space-4);
	}

	/* A `<p>` in the column, so it takes the page's gap and nothing else; and it is here
	   only while the boundary is not open, so at rest the panes start under the head. */
	.phase {
		margin: 0;
	}

	.strip {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--qmh-space-2) var(--qmh-space-4);
	}

	/* A label sits a word-space from what it names, the gap the picker's label keeps from
	   its control, so every name on the strip is the same distance from its value. */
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

	/* Wraps, because nothing on this route scrolls: the cluster's min-content is wider than
	   a phone's column, and what runs past the edge of a pinned, clipped workspace is
	   reachable by nothing. */
	.strip-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--qmh-space-2);
		margin-inline-start: auto;
	}

	/* The readouts are the harness's: `?stats` stands them up. */
	.strip:not([data-stats]) .stat {
		display: none;
	}

	/* Nothing left to read off the end of, so the controls hold the start edge. */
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

	/* The review bar's controls stand together, a cluster inside the cluster. */
	.review-bar {
		display: flex;
		flex-wrap: wrap;
		gap: var(--qmh-space-2);
	}

	/* The one pair on the strip whose value is a control rather than a readout, so the
	   label sits on its centre and not on the readouts' baseline. */
	.pick {
		display: flex;
		align-items: center;
		gap: var(--qmh-space);
	}

	/* The split's tracks, its gap, its frames and the width it shows one track at are
	   `.qm-split`'s and `.qm-frame`'s (THEMING §"The shell"). What is left here is the
	   split's pull on the height under the head and the strip, which is all of it. */
	.shell {
		flex: 1 1 0;
	}
</style>

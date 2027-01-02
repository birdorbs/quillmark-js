<!--
  The page, whole: quills filled in and worked live. Pick a quill, edit, watch it paint,
  read what it will not do.

  One document under two surfaces, and the workspace that joins them over the session it
  opens (`createWorkspace`): the editor (left) commits to `open.doc`, and the preview (right)
  paints the session. What is the page's own is around them: under the threshold a
  click on the page reveals the editor before the caret lands, and the strip over the paint
  says what refused.

  A document the engine refuses reaches no session, and the editor needs none: it mounts
  on the quill and the document alone, drawing the card the refusal named, while the
  preview says what refused. The edit that answers it tries the open again.

  A repack of the source quiver arrives as one signal, over Vite's socket under the dev
  server and over `quillmark serve --watch`'s event stream otherwise, and is answered by
  minting a fresh `Quiver`: a repack writes a new `quiver.json`, and the quill cache
  lives as long as the quiver does, so the quiver is dropped rather than invalidated.
  The document crosses, which is what
  makes an edit to a schema an edit to the thing the author is holding.

  The page `serve` and `build` lay stamps whether the author's
  controls show (Edit source, the Examples switch, the version stamp and where in the quill's
  own files a failure is), and without them a quill opens on its example. `serve --watch`
  stamps them on.

  A document the reader edited crosses a repack and a reload; one nobody touched is opened
  afresh by both, so an author sees the example as it now stands. What else
  outlives a boot is which quill, in the URL, since a link names it (`link.ts`), and
  whether a quill opens on its example, in the browser, since it is the author's habit
  rather than the link's (`examples.ts`).
-->
<script lang="ts">
	import { flushSync, onMount, tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import type {
		CoreSurface,
		Diagnostic,
		Document,
		Engine,
		FontFace,
		Quill,
		WorkerEngine
	} from '@quillmark/wasm';
	import type { Quiver } from '@quillmark/quiver';
	import { createWorkspace, init, Preview, VisualEditor } from '@quillmark/svelte';
	import type {
		EditorChange,
		DocPath,
		EditorError,
		Landing,
		PreviewSession,
		Workspace,
		WorkspaceState
	} from '@quillmark/svelte';
	import Picker from './Picker.svelte';
	import { keptImages, Refused, tabImages } from './images';
	import Markdown from './Markdown.svelte';
	import { examplesOn, sayExamples } from './examples';
	import { askedRef, resolveOrNewest, sayRef } from './link';
	import {
		catalogOf,
		followRepacks,
		labelOf as formLabel,
		openQuiver,
		authorControls,
		keepsDocuments,
		stampedLinks,
		stampedSite,
		type Catalog,
		type Site
	} from './quiver';
	import { openRef, type Opened } from './open';
	import { engineOverSuite, facesFor, fontLabels } from './engine';
	import { diagnosticsOf, messageOf, placeOf, unloaded } from './notes';
	import { paperOf, wayToPaper } from './print';
	import { save, stemOf } from './save';
	import Drawer from './Drawer.svelte';
	import * as drawer from './drawer';
	import type { Kept } from './drawer';
	import { dropFragment, heldDocument, heldId } from './doclink';
	import { focusOn } from './focus';
	import { hold, type Hold } from './hold';
	import { fileNameOf, nameOfFile, TYPE as FILE_TYPE } from './docfile';

	/** The dev server's signal that a repack landed. */
	const REPACKED = 'quillmark:quiver-repacked';
	/** The wasm compiled into this bundle, one of the four the build stamps. */
	const WASM = __CARRIED__['@quillmark/wasm'];

	/** The page's own refusal of a document whose template it does not serve. */
	const UNSERVED = 'app::template_unserved';

	type Phase =
		| { kind: 'booting' }
		| { kind: 'opening'; ref: string }
		| { kind: 'ready' }
		/** `own`: the message is the page's, and not the engine's. */
		| { kind: 'failed'; message: string; own?: boolean };

	/** The document on screen, and the workspace over it. */
	interface Mounted extends Opened {
		ws: Workspace<PreviewSession>;
	}

	/** A failure as the strip says it: the place in the quill's source, or that it is a field's. */
	interface Halt {
		said: string;
		message?: string;
		at?: string;
		field?: boolean;
		/** The preview did not load, and a press asks for it again. */
		again?: boolean;
	}

	/** A file the engine wrote, and the size of its first page. */
	interface Emitted {
		bytes: Uint8Array;
		name: string;
		type: string;
		first: { widthPt: number; heightPt: number };
	}

	// Held, not tracked: nothing in the markup reads them.
	let engine: Promise<Engine | WorkerEngine> | undefined;
	let quiver: Quiver | undefined;
	let core: CoreSurface | undefined;

	let phase = $state.raw<Phase>({ kind: 'booting' });
	let catalog = $state.raw<Catalog | undefined>();
	const site: Site | undefined = stampedSite();
	const links = stampedLinks();
	/** Whether the author's controls show; the app hides them. */
	const author = authorControls();
	/** Whether the page keeps what the reader edits: it does unless `web.save` is off. */
	const stores = keepsDocuments();
	/** Where the page keeps no documents, each form's edited one as stored, for the tab alone. */
	const aside = new Map<string, string>();
	/** Where the page keeps no documents, the forms edited here since their last download. */
	let loose = $state.raw<readonly string[]>([]);
	/** The edits made so far, so a download knows of one made while it was written. */
	let edits = 0;
	/** Where the pictures a reader adds live: kept as the document is. */
	const images = stores ? keptImages() : tabImages();
	let picked = $state.raw<{ name: string; version: string } | undefined>();
	let open = $state.raw<Mounted | undefined>();
	/** The workspace's state over the document on screen. */
	let live = $state.raw<WorkspaceState<PreviewSession> | undefined>();
	/** The faces the suite offers the editor's font picker, once a session has loaded them. */
	let fonts = $state.raw<FontFace[]>([]);
	/** The document as text, kept across an open that materialized no quill. */
	let held = $state.raw<string | undefined>();
	/** The `?quill=` a link asked for that names nothing served, said until the next pick. */
	let missed = $state.raw<string | undefined>();
	/** A version a link or document pinned that is not served, and the newest of its quill,
	 *  opened in its place; said until the next pick or edit. */
	let swapped = $state.raw<{ asked: string; opened: string } | undefined>();
	/** Whether the reader has edited the document on screen since it opened. */
	let edited = $state.raw(false);
	/** The fields the editor marks, in the form's order. An entry it refused is on the form and
	 *  not in the document, so the page prints the value before it. */
	let marked = $state.raw<DocPath[]>([]);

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
	/** The field to fix the last press landed on, which the strip's next press goes past. */
	let fixing: DocPath | undefined;
	/** The verb a field to fix refused, which the strip answers until the next edit. */
	let refusedVerb = $state.raw<typeof emitting | undefined>();
	/** The verb that `unemitted` refused. */
	let emitting = $state.raw<'Download' | 'Print'>('Download');

	/** The first diagnostic of the throw naming a place in the quill's source. */
	const placed = $derived(thrown.find((d) => d.location));
	/** Whether every refusal of the engine's is one the editor draws on its field. */
	const onFields = $derived.by(() => {
		if (!open) return false;
		const { schema } = open.quill;
		const errors = (live?.refused ?? []).filter((d) => d.severity === 'error');
		return errors.every(({ path }) => {
			const [head, field] = path ? core!.parseDocPath(path) : [];
			const kind =
				head?.seg === 'document' ? 'document' : head?.seg === 'card' ? head.kind : undefined;
			const card = kind && schema[kind];
			if (!card) return false;
			// The editor draws a title on every card, and on the document where the quill declares one.
			if (field?.seg === 'title') return kind !== 'document' || !!(card.title ?? card.fields.title);
			return field?.seg === 'field' && card.fields[field.name] !== undefined;
		});
	});
	/** The fields to fix before the page is the form's again, where the editor marks them all. */
	const toFix = $derived(onFields ? marked : []);

	/**
	 * What the strip above the pages stands for. Six failures reach it and one is shown, in
	 * this order: a render build that trapped, a field that needs fixing, a compile or open the
	 * engine refused, what a surface reported, an emit that would not write the file. `at` is
	 * the failure's place, which the author's page alone shows, as it does the engine's words.
	 */
	const halt = $derived.by((): Halt | undefined => {
		if (!open) return undefined;
		if (live?.status === 'trapped')
			return { said: 'The preview stopped', message: 'Reload the page to start it again.' };
		if (toFix.length) {
			const one = toFix.length === 1;
			const fields = one ? '1 field' : `${toFix.length} fields`;
			return {
				said: refusedVerb
					? `Fix ${fields} to ${refusedVerb.toLowerCase()}`
					: `${fields} ${one ? 'needs' : 'need'} fixing`,
				field: true
			};
		}
		const refused = live?.refused.length ? live.refused : thrown;
		if (surfaced && !refused.length)
			return surfaced.code === 'paint-failed'
				? { said: 'Couldn’t draw the page', message: author ? surfaced.message : undefined }
				: {
						said: 'Your last change wasn’t saved. Type it again.',
						message: author ? surfaced.message : undefined
					};
		const set = refused.length ? refused : unemitted;
		if (!set.length) return undefined;
		const note = set.find((d) => d.location) ?? set[0]!;
		const absent = live?.session ? undefined : unloaded(note);
		if (absent) return { said: absent, message: author ? note.message : undefined, again: true };
		return {
			said: !refused.length
				? `Couldn’t ${emitting === 'Print' ? 'print' : 'download'}`
				: live?.session
					? 'Couldn’t update the preview'
					: 'Couldn’t open the preview',
			at: author && note.location ? placeOf(note.location) : undefined,
			message: author || note.code === UNSERVED ? note.message : undefined
		};
	});

	/** Why nothing is open, in the reader's words; the author's page says the engine's too. */
	const unopenedFor = $derived.by((): string | undefined => {
		if (open || phase.kind !== 'failed' || phase.own) return undefined;
		return (thrown[0] && unloaded(thrown[0])) ?? (author ? undefined : 'The page didn’t load.');
	});

	/** What the reader is not shown, for whoever they ask. */
	$effect(() => {
		if (author || phase.kind !== 'failed' || phase.own) return;
		console.error(phase.message);
	});

	function fix(field: DocPath | undefined): void {
		if (!field) return;
		shown = 1;
		fixing = field;
		void editorRef?.focusField(field);
	}

	/** The strip's press: the next field to fix after the one the last press landed on, the
	 *  first again past the end. */
	function fixNext(): void {
		fix(toFix[(toFix.findIndex((field) => field === fixing) + 1) % toFix.length]);
	}

	/** Go to the first field to fix, in place of a file from `verb` that would carry the value
	 *  before the one on the form. Answers whether there was one. */
	function mending(verb: typeof emitting): boolean {
		if (!toFix.length) return false;
		refusedVerb = verb;
		fix(toFix[0]);
		return true;
	}

	/** Commit what is still being typed, then `mending`: a refused entry is marked by the commit. */
	function unfit(verb: typeof emitting): boolean {
		flushSync(commitFocused);
		return mending(verb);
	}

	/** Whether the form has nothing to draw: a document card with no field and no body, no card
	 *  kind to add and no card in the document, which is how `adopt` leaves a quill. */
	const formless = $derived.by(() => {
		if (!open) return false;
		const schema = open.quill.schema;
		const kinds = Object.keys(schema);
		return (
			kinds.length === 1 &&
			Object.keys(schema.document.fields).length === 0 &&
			schema.document.body == null &&
			open.doc.cardCount === 0
		);
	});

	/** Whether a repack put the document where it is; an import says nothing. */
	let repacked = $state.raw(false);

	// Surface handles the workspace reaches the two surfaces through.
	let editorRef:
		| {
				setCaret(at: Landing): Promise<void>;
				focusField(field: DocPath): Promise<void>;
				undo(): void;
				redo(): void;
		  }
		| undefined = $state.raw();
	let previewRef: ReturnType<typeof Preview> | undefined = $state.raw();

	/** Which of the split's two tracks is showing; read only under the preset's threshold. */
	let shown = $state.raw<1 | 2>(1);

	/** The head draws the arrows for a hand with no undo key. */
	const touch = new MediaQuery('(pointer: coarse)');
	/** What the head's arrows draw by. */
	let history = $state.raw({ canUndo: false, canRedo: false });
	/** Undo or redo, on the form's pane, where the change is. */
	function step(way: 'undo' | 'redo'): void {
		if (redo?.matches(':popover-open')) redo.hidePopover();
		shown = 1;
		editorRef?.[way]();
	}

	/** Beside undo where the head is wide, and a popover a hold on undo drops where it is narrow. */
	let redo: HTMLButtonElement | undefined = $state.raw();
	let pressing: ReturnType<typeof setTimeout> | undefined;
	/** Whether the press under way dropped redo, so its release is not also an undo. */
	let byPress = false;

	function pressUndo(event: PointerEvent): void {
		event.preventDefault();
		byPress = false;
		clearTimeout(pressing);
		pressing = setTimeout(() => {
			if (!redo || redo.checkVisibility()) return;
			byPress = true;
			redo.showPopover();
		}, 450);
	}

	/** A finger that dropped redo can slide onto it and lift there. */
	function liftUndo(event: PointerEvent): void {
		clearTimeout(pressing);
		if (byPress && redo?.contains(document.elementFromPoint(event.clientX, event.clientY)))
			redo.click();
	}

	function tapUndo(event: MouseEvent): void {
		event.preventDefault();
		if (!byPress && history.canUndo) step('undo');
	}

	function placeRedo(event: ToggleEvent): void {
		byPress = event.newState === 'open';
		const at = redo?.previousElementSibling?.getBoundingClientRect();
		if (!byPress || !redo || !at) return;
		redo.style.insetBlockStart = `${at.bottom}px`;
		redo.style.insetInlineStart = `${at.left + (at.width - redo.offsetWidth) / 2}px`;
	}

	/** The verbs' list, a menu where the head is narrow and a row where it is not. */
	let menu: HTMLElement | undefined = $state.raw();

	/** The menu opens on its first verb, so a keyboard lands in what it opened. */
	function opened(event: ToggleEvent): void {
		if (event.newState === 'open')
			focusOn(menu?.querySelector<HTMLButtonElement>('button:not(:disabled)'));
	}

	/** Run a verb from the list, closing the menu first where it is one: a download or a
	 *  panel opened from it is the answer, and the menu left open would cover it. */
	function act(verb: () => unknown): void {
		if (menu?.matches(':popover-open')) menu.hidePopover();
		void verb();
	}

	// ── Opening ─────────────────────────────────────────────────────────────────
	/** Whether an open is in flight, which ends as the form stands: the picker is inert while one is. */
	const busy = $derived(phase.kind === 'booting' || phase.kind === 'opening');

	/** The open in progress; the loser of two overlapping opens drops what it built. */
	let turn = 0;

	/**
	 * The engine, asked for only once a form is in hand, so its fonts take none of the
	 * connection from what the form waits on. A suite that does not load is dropped, so the
	 * next open asks again.
	 */
	function renderer(): Promise<Engine | WorkerEngine> {
		if (engine) return engine;
		const built = (engine = engineOverSuite());
		built.catch(() => {
			if (engine === built) engine = undefined;
		});
		return built;
	}

	function loadFaces(quill: Quill, mine: number): void {
		void facesFor(renderer(), quill).then((faces) => {
			if (mine === turn) fonts = faces;
		});
	}

	/** Take in what the workspace over the document on screen reports. */
	function track(state: WorkspaceState<PreviewSession>, at: Mounted, mine: number): void {
		const had = live?.session;
		live = state;
		thrown = [];
		writes = state.formats.includes('pdf');
		words = state.formats.includes('docx');
		if (state.session && !had) {
			phase = { kind: 'ready' };
			loadFaces(at.quill, mine);
		} else if (state.status === 'trapped') {
			// The strip over the paint says why; the picker stands free, since the next open
			// starts another Worker. In the single file it ends the same way.
			phase = { kind: 'ready' };
		} else if (!state.session && state.status === 'refused') {
			// Failed with the surfaces up: the head says the state, and the strip over the
			// preview says what the engine would not take.
			phase = { kind: 'failed', message: state.refused[0]!.message };
		}
	}

	/** Open the page: the engine, the quills, then the document the reader had or a new one. */
	async function boot(): Promise<void> {
		phase = { kind: 'booting' };
		try {
			// `init` instantiates the core and latches the surface the editor's codec
			// reads synchronously. The quiver needs no core to open, and awaits the
			// same memoized gate to materialize a quill.
			[core, quiver] = await Promise.all([init(), openQuiver()]);
			catalog = catalogOf(quiver);
			const at = firstOpen(quiver, catalog);
			if (gone) return;
			if (!at) {
				phase = { kind: 'failed', message: 'No templates here yet.', own: true };
				return;
			}
			if (await bootKept()) return;
			await pick(at.name, at.version);
		} catch (err) {
			if (gone) return;
			thrown = diagnosticsOf(err);
			phase = { kind: 'failed', message: messageOf(err) };
		} finally {
			if (!open) again = boot;
		}
	}
	/** The page is being taken down. */
	let gone = false;

	/**
	 * Replace what is mounted with `ref`, over `carry` when the document should cross. The
	 * surfaces go before the old workspace frees its session, and the old document after.
	 */
	async function mount(ref: string, carry?: string | Document): Promise<void> {
		if (!quiver) return;
		const mine = ++turn;
		// A boot and a repack answer no press, so neither moves the focus.
		const pressed = phase.kind !== 'booting' && !repacked;
		phase = { kind: 'opening', ref };
		// A repack that lands before this open does carries the same text.
		held = typeof carry === 'string' ? carry : undefined;
		const previous = open;
		open = undefined;
		live = undefined;
		await previous?.ws.dispose(tick);
		previous?.doc.free();
		surfaced = undefined;
		unemitted = [];
		try {
			const next = await openRef(quiver, ref, carry, examples);
			if (mine !== turn) return next.doc.free();
			held = undefined;
			thrown = [];
			carried = next.carry.stranded;
			stand(next, mine);
			phase = { kind: 'ready' };
			// A repack carries only what the reader edited.
			edited = repacked && carry !== undefined;
			marked = [];
			fixing = undefined;
			refusedVerb = undefined;
		} catch (err) {
			if (mine !== turn) return;
			// No quill to stand a surface on, so the panes go and the room they had says
			// why. The document waits it out as text.
			thrown = diagnosticsOf(err);
			carried = [];
			phase = { kind: 'failed', message: messageOf(err) };
			again = () => mount(ref, carry);
		}
		if (pressed) await refocus();
	}

	/** Put `next` on screen, with a workspace over it. */
	function stand(next: Opened, mine: number): void {
		const ws = createWorkspace<PreviewSession>({
			engine: renderer(),
			quill: next.quill,
			doc: next.doc,
			editor: () => editorRef,
			preview: () => previewRef,
			diagnostics: () => [...carried, ...unemitted],
			attachments: images,
			onState: (state) => {
				if (open?.ws === ws) track(state, open, mine);
			}
		});
		open = { ...next, ws };
		live = ws.state;
	}

	/** What opens the page again where nothing is open. */
	let again: () => Promise<void> = boot;
	/** Ask again for what did not load. A form that stands keeps its document, its caret and its
	 *  history, and takes a new workspace. */
	async function tryAgain(): Promise<void> {
		if (!open) await again();
		else {
			engine = undefined;
			phase = { kind: 'ready' };
			const { ws, ...at } = open;
			stand(at, turn);
			void ws.dispose();
		}
		await refocus();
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
	 * own quill and is believed.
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
		const at = landing(quiver!, asked) ?? picked;
		if (!at) return 'there are no quills to open';
		sourceText = undefined;
		flush();
		// Another quill's document is another document.
		if (at.name !== picked?.name) leave();
		repacked = false;
		picked = at;
		held = undefined;
		await mount(`${at.name}@${at.version}`, text);
		if (open?.carry.how === 'carried') {
			edited = true;
			saveEdit();
		}
		return undefined;
	}

	// ── The examples ────────────────────────────────────────────────────────────
	/** Whether a quill opens on its example document rather than the seed. */
	let examples = $state.raw(!author || examplesOn());

	/** Either way the quill opens afresh, in place of the document in hand. */
	async function toggleExamples(): Promise<void> {
		examples = !examples;
		sayExamples(examples);
		if (!open || !picked) return;
		leave();
		await pick(picked.name, picked.version);
	}

	// ── The file ────────────────────────────────────────────────────────────────
	/** Whether the quill on screen writes a document as one file, which `pdf` is and the
	 *  raster formats are not. Taken to until the engine says, so the control holds its place. */
	let writes = $state.raw(true);
	/** Whether it writes Word, which a Typst quill does and an acroform one does not. */
	let words = $state.raw(true);
	/** Whether the document leaves as a file to reopen, which it does where the page keeps
	 *  documents. */
	const keeps = stores;
	/** Whether Download PDF has formats past it, under its caret. */
	const past = $derived(words || keeps);

	/**
	 * The document as the file a reader keeps, named by the reader's name for it, else by its
	 * form's label, never its version, since whoever they send it to reads the name.
	 * It renders once the last edit is compiled, and nothing where that marks a field. Where the
	 * engine refuses the document, the file is the last good compile the preview still paints,
	 * which the strip over the pages says. A refusal of the file lands in `unemitted`, its own
	 * lane beside the compile's.
	 */
	async function emit(format: 'pdf' | 'docx', verb: typeof emitting): Promise<Emitted | undefined> {
		const at = open;
		if (!at || !live?.session) return undefined;
		const was = unemitted;
		const label = labelOf(quillOf(at.ref));
		const stem = stemOf(kept?.name || sentName || '') || stemOf(label) || quillOf(at.ref);
		let file: Emitted | undefined;
		let failed: Diagnostic[] = [];
		try {
			await at.ws.flush();
			await tick();
			if (open !== at || mending(verb)) return undefined;
			const { session, refused } = at.ws.state;
			const artifact = refused.length
				? (await session?.render({ format }))?.artifacts[0]
				: await at.ws.render(format);
			if (artifact && session) {
				const { bytes, mimeType: type } = artifact;
				file = { bytes, name: `${stem}.${format}`, type, first: session.pageSize(0) };
			}
		} catch (err) {
			failed = diagnosticsOf(err);
		}
		// A pick while the Worker rendered freed the session, and its refusal is not the next one's.
		if (open !== at) return file;
		if (!file) shown = 2;
		emitting = verb;
		unemitted = failed;
		// The editor's diagnostics carry the emit's, and are re-read at a compile.
		if (was.length || unemitted.length) at.ws.wrote(true);
		return file;
	}

	async function download(format: 'pdf' | 'docx'): Promise<void> {
		if (unfit('Download')) return;
		const form = picked?.name;
		const was = edits;
		const file = await emit(format, 'Download');
		if (!file) return;
		save(file.bytes, file.name, file.type);
		if (was === edits) loose = loose.filter((name) => name !== form);
	}

	/** Whether a print is on its way, so a second press opens no second dialog. */
	let printing = false;

	async function printPdf(ready?: Emitted): Promise<void> {
		if (printing || (!ready && unfit('Print'))) return;
		printing = true;
		const way = wayToPaper();
		try {
			const file = ready ?? (await emit('pdf', 'Print'));
			if (!file) return way.drop();
			const paper = paperOf(file.first);
			if (paper) say(`Load ${paper} paper and print at 100%.`, 12_000);
			const went = await way.send(file.bytes, file.name);
			if (went === 'late')
				say('The PDF is ready.', 20_000, { name: 'Print', run: () => printPdf(file) });
			else if (went === 'blocked')
				say('The browser blocked the print tab. Download the PDF and print it.', 6000);
		} finally {
			printing = false;
		}
	}

	/** A pick is a different document, so nothing crosses. */
	async function pick(name: string, version: string): Promise<void> {
		picked = { name, version };
		held = undefined;
		await mount(`${name}@${version}`);
		if (open) drawer.sayTabDocument(drawer.FRESH);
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

	/** `asked`, else the newest version of its quill, saying so in `swapped`. */
	function landing(from: Quiver, asked: string): { name: string; version: string } | undefined {
		swapped = undefined;
		const at = resolveOrNewest((ref) => from.resolve(ref), asked);
		if (!at) return undefined;
		const [name, version] = at.ref.split('@');
		swapped = at.exact ? undefined : { asked, opened: version! };
		return { name: name!, version: version! };
	}

	/**
	 * The quill a boot opens: what the URL asks for where the quiver holds it, else the
	 * catalog's first; the write below corrects the address bar.
	 */
	function firstOpen(from: Quiver, next: Catalog): { name: string; version: string } | undefined {
		const asked = askedRef();
		const at = asked === undefined ? undefined : landing(from, asked);
		if (at) return at;
		missed = asked;
		const first = next.quills[0];
		if (!first) return undefined;
		return { name: first.name, version: first.versions[0] };
	}

	// The address bar names the quill on screen, whichever way it got there.
	// It waits on a quill so it does not clear the URL
	// before the boot has read it.
	$effect(() => {
		if (picked) sayRef(`${picked.name}@${picked.version}`);
	});

	/**
	 * A repack landed: mint a fresh `Quiver`, re-read the catalog, and carry the reader's
	 * document into the quill that came out, on its newest version where the one on screen went
	 * away. A document nobody edited gives way to the example as it now stands, and a quill that
	 * vanished to the catalog's first.
	 */
	async function reload(): Promise<void> {
		repacked = true;
		let next: Catalog;
		try {
			quiver = await openQuiver();
			next = catalogOf(quiver);
			catalog = next;
		} catch (err) {
			thrown = diagnosticsOf(err);
			phase = { kind: 'failed', message: messageOf(err) };
			again = reload;
			return;
		}
		if (swapped && resolved(quiver, swapped.asked)) swapped = undefined;
		// Read once the quiver is in: the author types on while it is fetched.
		saveNow();
		const was = picked && `${picked.name}@${picked.version}`;
		const at = was && resolveOrNewest((ref) => quiver!.resolve(ref), was)?.ref;
		if (!at) {
			// The document has nothing to land in; a kept one stays in the drawer.
			leave();
			const first = next.quills[0];
			if (first) return pick(first.name, first.versions[0]);
			thrown = [];
			phase = { kind: 'failed', message: 'No templates here yet.', own: true };
			return;
		}
		const [name, version] = at.split('@');
		picked = { name: name!, version: version! };
		let carry: string | Document | undefined;
		if (edited || kept || making || held !== undefined) {
			// The text names its version, so it crosses to that one alone. The stored document
			// crosses to any, and stands in where the last open left no text.
			if (at === was) carry = open ? open.doc.toMarkdown() : held;
			const stored = open ? open.doc.toStored() : (kept ?? making)?.stored;
			if (carry === undefined && stored) carry = core!.Document.fromStored(stored);
		}
		await mount(at, carry);
		// The seed stands in for a document that was refused, and is not that document.
		if (open?.carry.how === 'reseeded') {
			leave();
			repacked = true;
		}
	}

	// An edited document is kept, so the browser asks before it unloads only where a save
	// failed, and where the page keeps nothing, where an edit has not been downloaded.
	function beforeUnload(event: BeforeUnloadEvent): void {
		saveNow();
		if (stores ? (edited && !kept) || refused.length : loose.length) event.preventDefault();
	}

	/** Write what the focused control holds until it is left, a number or an equation half typed. */
	function commitFocused(): void {
		const at = document.activeElement;
		if (at instanceof HTMLElement && at.closest('.qm-pane, .doc-name')) at.blur();
	}

	function saveNow(): void {
		commitFocused();
		flush();
	}

	/** A hidden page may never run again: a phone ends one with no word to it. */
	function hidden(): void {
		if (document.visibilityState === 'hidden') flush();
	}

	/** A pick from the picker: the reader chose, so a missed link is no longer the news. */
	function chose(name: string, version: string): void {
		missed = undefined;
		swapped = undefined;
		leave();
		const edits = aside.get(name);
		if (edits !== undefined) void openStored(edits);
		else void pick(name, version);
	}

	// ── The drawer ──────────────────────────────────────────────────────────────
	// The page keeps a document from its first edit, whatever it opened from
	// (INVARIANTS §"The app keeps what the reader edits").

	/** The kept document on screen; undefined until the reader edits what opened. */
	let kept = $state.raw<Kept | undefined>();
	/** Whether another tab holds the document on screen. */
	let readOnly = $state.raw(false);
	let holding: Hold | undefined;
	/** The id of the link the unkept document on screen came from. */
	let linked: string | undefined;
	/** The name the unkept document on screen came by, which its first edit keeps. */
	let sentName = $state.raw<string | undefined>();
	/** What a link names, where the reader's edited copy of it opened instead. */
	let asSent = $state.raw<{ stored: string; link: string } | undefined>();
	let shelf = $state.raw<Kept[]>([]);
	let drawerOpen = $state.raw(false);
	/** A deleted document, kept for Undo until the toast goes. */
	let undone = $state.raw<Kept | undefined>();
	/** Whether the deleted document was the one on screen, which Undo opens again. */
	let undidOpen = false;
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	/** The document on screen between its first edit and the browser taking it. */
	let making: Kept | undefined;
	/** The documents whose last save the browser refused, as a full store does, each as that save
	 *  had it: held for the tab, on screen or not, until one lands. */
	let refused = $state.raw<Kept[]>([]);
	/** The one the head speaks of: the document on screen before any other. */
	const unsaved = $derived(refused.find((d) => d.id === onScreen) ?? refused[0]);
	let onScreen = $state.raw<string | undefined>();
	/** A link that did not open, said until the next edit or pick: `expired` where the server no
	 *  longer holds its document, `unopened` where that document did not open here. */
	let badLink = $state.raw<'expired' | 'unopened' | undefined>();
	/** Why the file the reader opened did not, said until the next edit or open. */
	let badFile = $state.raw<string | undefined>();
	/** Why the picture the reader chose was not added, said until the next edit or open. */
	let badImage = $state.raw<string | undefined>();

	const quillOf = (ref: string): string => ref.split('@')[0]!;
	const labelOf = (name: string): string => formLabel(catalog, name);
	/** The forms New offers, each by its label with its description beside. */
	const forms = $derived(
		(catalog?.quills ?? []).map((q) => ({
			name: q.name,
			label: labelOf(q.name),
			...(q.description ? { description: q.description } : {})
		}))
	);
	const nameOf = (doc: Kept): string => doc.name || labelOf(doc.quill);

	/** The tab carries the document's name before the site's, as the head does. */
	const siteTitle = document.title;
	$effect(() => {
		const named = kept ? nameOf(kept) : sentName;
		document.title = named ? `${named} · ${siteTitle}` : siteTitle;
	});

	/** Let go of the document on screen, so the next open is not this tab's to reload. */
	function leave(): void {
		saveNow();
		repacked = false;
		making = undefined;
		onScreen = undefined;
		if (!stores && edited && open && picked) aside.set(picked.name, open.doc.toStored());
		holding?.release();
		holding = undefined;
		kept = undefined;
		readOnly = false;
		linked = undefined;
		sentName = undefined;
		asSent = undefined;
		badLink = undefined;
		badFile = undefined;
		badImage = undefined;
		drawer.sayTabDocument(undefined);
	}

	function lost(): void {
		clearTimeout(saveTimer);
		saveTimer = undefined;
		holding = undefined;
		readOnly = true;
	}

	/** A stored document parsed, with the quill it opens on; undefined, with the reason on
	 *  screen, where it does not parse or its form is not served. */
	function arriving(
		stored: string
	): { parsed: Document; at: { name: string; version: string } } | undefined {
		let parsed: Document;
		try {
			parsed = core!.Document.fromStored(stored);
		} catch (err) {
			thrown = diagnosticsOf(err);
			return undefined;
		}
		const was = swapped;
		const at = landing(quiver!, parsed.quillRef);
		if (at) return { parsed, at };
		swapped = was;
		thrown = [
			{
				severity: 'error',
				code: UNSERVED,
				message: `The “${quillOf(parsed.quillRef)}” template isn’t available here.`
			}
		];
		parsed.free();
		return undefined;
	}

	/** What a stored document opens as: the reader's own `doc`, whose lock `steal` takes from
	 *  another tab, or an unkept one with the link and the name it came by. */
	interface Opening {
		doc?: Kept;
		steal?: boolean;
		link?: string;
		name?: string;
	}

	/**
	 * Open a stored document in place of the one on screen. One that does not open leaves that
	 * one as it stands, still saving. Answers whether it opened.
	 */
	async function openStored(stored: string, as: Opening = {}): Promise<boolean> {
		if (!quiver || !core) return false;
		const { doc } = as;
		let mine = doc;
		let taken: Hold | undefined;
		let stolen = false;
		if (doc) {
			// The lock before the read: the tab that held it may have saved since `doc` was listed.
			taken = await hold(doc.id, as.steal ?? false, () => {
				stolen = true;
				if (kept?.id === doc.id) lost();
			});
			mine = await latest(doc);
		}
		const next = arriving(mine?.stored ?? stored);
		if (!next) {
			taken?.release();
			return false;
		}
		if (!mine || mine.id !== kept?.id) leave();
		linked = as.link;
		sentName = as.name;
		missed = undefined;
		drawerOpen = false;
		picked = next.at;
		held = undefined;
		kept = mine;
		onScreen = mine?.id;
		holding = stolen ? undefined : taken;
		readOnly = mine !== undefined && !holding;
		if (mine) drawer.sayTabDocument(mine.id);
		await mount(`${next.at.name}@${next.at.version}`, next.parsed);
		return true;
	}

	async function openKept(doc: Kept): Promise<void> {
		drawerOpen = false;
		if (doc.id === onScreen) return refocus();
		await openStored(doc.stored, { doc });
	}

	/** Move editing to this tab, from what the other tab last saved. */
	async function editHere(): Promise<void> {
		const doc = kept;
		if (doc) await openStored(doc.stored, { doc, steal: true });
	}

	async function openAsSent(): Promise<void> {
		const sent = asSent;
		if (sent) await openStored(sent.stored, { link: sent.link });
	}

	/** Put `doc` in the drawer. Answers whether the browser took it. */
	async function store(doc: Kept): Promise<boolean> {
		const took = await drawer.put(doc).then(
			() => true,
			() => false
		);
		refused = [...refused.filter((d) => d.id !== doc.id), ...(took ? [] : [doc])];
		if (took) retry();
		return took;
	}

	/** Try the refused saves again, the browser having room. The document on screen saves as it
	 *  stands, so an older copy of it never lands over a newer, and one another tab has saved
	 *  since is that tab's. */
	function retry(): void {
		for (const doc of refused) {
			if (doc.id === onScreen) continue;
			void latest(doc).then((now) => {
				if (doc.id === onScreen || !refused.includes(doc)) return;
				if (now === doc) void store(doc);
				else refused = refused.filter((d) => d !== doc);
			});
		}
	}

	/** The document on screen becomes the reader's, at its first edit. */
	async function keep(): Promise<void> {
		const at = open;
		if (!at || !picked || kept || making) return;
		const now = Date.now();
		making = {
			id: drawer.newId(),
			quill: picked.name,
			name: sentName ?? '',
			stored: at.doc.toStored(),
			made: now,
			edited: now,
			...(linked ? { link: linked } : {})
		};
		onScreen = making.id;
		await firstSave(making);
	}

	/** Save the document in the making; the head names it once the browser takes it. */
	async function firstSave(doc: Kept): Promise<void> {
		if (!(await store(doc)) || making?.id !== doc.id) return;
		kept = making;
		making = undefined;
		asSent = undefined;
		linked = undefined;
		sentName = undefined;
		drawer.persist();
		drawer.sayTabDocument(doc.id);
		dropFragment();
		const taken = await hold(doc.id, false, () => {
			if (kept?.id === doc.id) lost();
		});
		if (kept?.id === doc.id) holding = taken;
		else taken?.release();
	}

	function flush(): void {
		if (saveTimer === undefined) return;
		clearTimeout(saveTimer);
		saveTimer = undefined;
		const doc = kept ?? making;
		if (!doc || !open || readOnly) return;
		const now = { ...doc, stored: open.doc.toStored(), edited: Date.now() };
		if (kept) {
			kept = now;
			void store(now);
		} else {
			making = now;
			void firstSave(now);
		}
	}

	/** Not put off by the next edit, so typing without a pause is saved as it goes. */
	function saveSoon(): void {
		saveTimer ??= setTimeout(flush, 400);
	}

	function rename(name: string): void {
		const named = name.trim();
		if (making) {
			// The first save is on its way with the name before this one.
			making = { ...making, name: named };
			return saveSoon();
		}
		if (!kept) {
			if (named === (sentName ?? '')) return;
			sentName = named || undefined;
			void keep();
			return;
		}
		kept = { ...kept, name: named };
		void store(kept);
	}

	/** Enter commits the name and Escape takes it back, each ending the edit. */
	function nameKey(event: KeyboardEvent): void {
		const input = event.currentTarget as HTMLInputElement;
		if (event.key === 'Escape') input.value = kept?.name ?? '';
		else if (event.key !== 'Enter') return;
		event.preventDefault();
		input.blur();
	}

	let docsToggle: HTMLButtonElement | undefined = $state.raw();
	let editorPane: HTMLElement | undefined = $state.raw();
	let previewPane: HTMLElement | undefined = $state.raw();

	/** Take up a focus whose control the press removed, which else starts over at the top of the
	 *  page. An inert editor, another tab holding the document, leaves it to the toggle. */
	async function refocus(to?: HTMLElement): Promise<void> {
		await tick();
		for (const at of [to ?? editorPane, docsToggle]) {
			if (document.activeElement !== document.body) return;
			focusOn(at, { preventScroll: true });
		}
	}

	function closeDrawer(restore: boolean): void {
		drawerOpen = false;
		if (restore) focusOn(docsToggle);
	}

	async function toggleDrawer(): Promise<void> {
		if (drawerOpen) {
			drawerOpen = false;
			return;
		}
		flush();
		shelf = await listed();
		drawerOpen = true;
	}

	/** `doc` as last saved: by another tab since it was listed, or by this one where the browser
	 *  refused it. */
	async function latest(doc: Kept): Promise<Kept> {
		const saved = await drawer.get(doc.id).catch(() => undefined);
		const here = refused.find((d) => d.id === doc.id);
		if (here && !(saved && saved.edited > here.edited)) return here;
		return saved ?? doc;
	}

	/** The reader's documents, newest edit first, each refused save in place of what it was to
	 *  replace. The author's page lists those of the quills it serves. */
	async function listed(): Promise<Kept[]> {
		let all = await drawer.list().catch(() => []);
		// Every quill an author serves shares one address, and so one database.
		if (author) all = all.filter((d) => resolved(quiver!, d.quill));
		const saved = all.filter((d) => !refused.some((r) => r.id === d.id));
		return [...refused, ...saved].sort((a, b) => b.edited - a.edited);
	}

	async function duplicate(doc: Kept): Promise<void> {
		flush();
		const now = Date.now();
		const copy: Kept = {
			id: drawer.newId(),
			quill: doc.quill,
			name: `${nameOf(doc)} copy`,
			stored: ((doc.id === onScreen && (kept ?? making)) || (await latest(doc))).stored,
			made: now,
			edited: now
		};
		if (await store(copy)) await openKept(copy);
	}

	async function trash(doc: Kept): Promise<void> {
		saveNow();
		const saved = await latest(doc);
		await drawer.remove(doc.id);
		refused = refused.filter((d) => d.id !== doc.id);
		shelf = shelf.filter((d) => d.id !== doc.id);
		// The open one as it stands, edits since the drawer was listed included.
		undone =
			doc.id === onScreen && open
				? { ...(kept ?? making ?? saved), stored: open.doc.toStored() }
				: saved;
		said = undefined;
		undidOpen = doc.id === onScreen;
		if (!undidOpen) {
			// The delete made room.
			retry();
			if (refused.some((d) => d.id === onScreen)) saveSoon();
			return;
		}
		// The next document opens in its place, so what is on screen is still the reader's.
		clearTimeout(saveTimer);
		saveTimer = undefined;
		leave();
		const next = shelf[0];
		const opened = next !== undefined && (await openStored(next.stored, { doc: next }));
		if (!opened && picked) await pick(picked.name, picked.version);
		drawerOpen = true;
	}

	async function undo(): Promise<void> {
		const doc = undone;
		if (!doc || !(await store(doc))) return;
		undone = undefined;
		toastHeld = false;
		shelf = await listed();
		if (!undidOpen) return refocus(docsToggle);
		await openStored(doc.stored, { doc });
		drawerOpen = true;
	}

	/**
	 * Open a file Download editable copy wrote, kept at once: the reader chose it, and it is how their
	 * work returns to a drawer the browser cleared. A file whose document the drawer holds as
	 * it stands opens that one. A file that does not parse, or names a quill not served, is
	 * refused and the document on screen stays.
	 */
	async function openFile(file: File): Promise<void> {
		if (!quiver || !core) return;
		drawerOpen = false;
		badFile = undefined;
		let stored: string;
		let ref: string;
		let at: { name: string; version: string } | undefined;
		// The drawer holds a document under the ref it opened on, conformed to that quill.
		let landed: string;
		try {
			stored = await file.text();
			const probe = core.Document.fromStored(stored);
			try {
				ref = probe.quillRef;
				at = resolved(quiver, ref) ?? resolved(quiver, ref.split('@')[0]!);
				if (at) {
					probe.setQuillRef(`${at.name}@${at.version}`);
					(await quiver.getQuill(probe.quillRef)).conform(probe);
				}
				landed = probe.toStored();
			} finally {
				probe.free();
			}
		} catch {
			badFile = 'That isn’t a file from this app.';
			return;
		}
		if (!at) {
			badFile = `That file is a “${ref.split('@')[0]}” template, which isn’t available here.`;
			return;
		}
		flush();
		const same = (await listed()).find((d) => d.stored === stored || d.stored === landed);
		if (same) return openKept(same);
		const landedIn = await openStored(stored, { name: nameOfFile(file.name) || undefined });
		if (landedIn && open) await keep();
	}

	/** A file dragged over the page is offered the drop. */
	function dragOver(event: DragEvent): void {
		if (!stores || !event.dataTransfer?.types.includes('Files')) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';
	}

	/** A JSON file dropped is the page's wherever it lands, before the editor under it can
	 *  take it as text; any other file is the page's where nothing under it took it. */
	function dropping(event: DragEvent, first: boolean): void {
		const file = event.dataTransfer?.files[0];
		if (!stores || event.defaultPrevented || !file) return;
		if (first && !/\.json$/i.test(file.name)) return;
		event.preventDefault();
		event.stopPropagation();
		void openFile(file);
	}

	/** The document on screen as a file, named as the head names it. */
	function saveFile(): void {
		const at = open;
		if (!at || !picked) return;
		saveNow();
		const name = kept ? nameOf(kept) : (sentName ?? labelOf(picked.name));
		save(at.doc.toStored(), fileNameOf(name, quillOf(at.ref)), FILE_TYPE);
	}

	/** A new document of `quill`, on its example: a form is chosen where a document starts. */
	function startNew(quill: string): void {
		drawerOpen = false;
		missed = undefined;
		swapped = undefined;
		leave();
		const versions = catalog?.quills.find((q) => q.name === quill)?.versions;
		if (versions) void pick(quill, versions[0]);
	}

	// ── The verbs ───────────────────────────────────────────────────────────────
	/** The other formats, under Download's caret. */
	let formats: HTMLElement | undefined = $state.raw();
	/** What a verb did, said in the toast for `ms`, with what it offers to do about it. */
	interface Said {
		text: string;
		ms: number;
		offer?: { name: string; run: () => unknown };
	}
	let said = $state.raw<Said | undefined>();
	/** Whether the pointer or the focus is in a toast, which stays while it is. */
	let toastHeld = $state.raw(false);

	function say(text: string, ms: number, offer?: Said['offer']): void {
		said = { text, ms, ...(offer ? { offer } : {}) };
	}

	$effect(() => {
		if (!said || toastHeld) return;
		const timer = setTimeout(() => (said = undefined), said.ms);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		if (!undone || toastHeld) return;
		const timer = setTimeout(() => (undone = undefined), 6000);
		return () => clearTimeout(timer);
	});

	/** Wide, the other formats drop under the caret; narrow, they are rows of the ⋯ menu. */
	function placeFormats(event: ToggleEvent): void {
		if (event.newState !== 'open' || !formats) return;
		const at = (event.target as HTMLElement).previousElementSibling?.getBoundingClientRect();
		if (!at) return;
		formats.style.insetBlockStart = `${at.bottom}px`;
		formats.style.insetInlineEnd = `${window.innerWidth - at.right}px`;
	}

	function formatAct(verb: () => unknown): void {
		if (formats?.matches(':popover-open')) formats.hidePopover();
		act(verb);
	}

	/** ⌘P or Ctrl+P prints the document, not the page's chrome the browser would print. */
	function printKey(event: KeyboardEvent): void {
		if (event.key !== 'p' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey)
			return;
		if (!writes || !live?.session) return;
		event.preventDefault();
		void printPdf();
	}

	/** Open the document the address's link names: the reader's copy of it where they have one,
	 *  else the document the server holds, which is kept at once, since the server lets go of it. */
	async function openLink(): Promise<boolean> {
		const link = heldId();
		if (link === undefined) return false;
		let bad: typeof badLink = 'unopened';
		try {
			const copy = stores ? await drawer.byLink(link).catch(() => undefined) : undefined;
			const sent = await heldDocument(link).catch((err: unknown) => {
				if (copy) return undefined;
				throw err;
			});
			if (!sent && !copy) bad = 'expired';
			for (const [key, bytes] of Object.entries(sent?.images ?? {}))
				await images.put(key, bytes).catch(() => {});
			const stored = copy?.stored ?? sent?.stored;
			// The copy on screen already is the reader's, its lock this tab's.
			const opened =
				(copy !== undefined && copy.id === kept?.id) ||
				(stored !== undefined && (await openStored(stored, copy ? { doc: copy } : { link })));
			// A copy kept as it arrived is not the reader's edit until they make one.
			if (opened && copy && sent && copy.edited > copy.made) asSent = { stored: sent.stored, link };
			if (opened && open) {
				if (!copy && stores) await keep();
				return true;
			}
		} catch {
			// The head says the link did not open.
		}
		badLink = bad;
		dropFragment();
		return false;
	}

	/** Where the page boots: a link's document, else this tab's, else the last-edited one served
	 *  here, and with nothing kept the example opens. A tab left on a fresh form and an address
	 *  naming another quill open afresh, and a link that did not open is still said over what
	 *  opened in its place. */
	async function bootKept(): Promise<boolean> {
		if (!author && (await openLink())) return true;
		if (!stores) return false;
		const bad = badLink;
		const asked = askedRef()?.split('@')[0];
		const id = drawer.tabDocument();
		if (id === drawer.FRESH) return false;
		const mine = id ? await drawer.get(id).catch(() => undefined) : undefined;
		const last = (await drawer.list().catch(() => [])).find((d) => resolved(quiver!, d.quill));
		for (const doc of [mine, last]) {
			if (!doc || (asked !== undefined && asked !== doc.quill)) continue;
			const landed = await openStored(doc.stored, { doc });
			badLink = bad;
			if (open) return true;
			if (!landed) continue;
			// An author's quill mid-edit keeps the document for the repack that mends it.
			if (author && !(await loads(`${picked!.name}@${picked!.version}`))) return true;
			leave();
		}
		return false;
	}

	const loads = (ref: string): Promise<boolean> =>
		quiver!.getQuill(ref).then(
			() => true,
			() => false
		);

	// ── The surfaces ────────────────────────────────────────────────────────────
	function handleChange(change: EditorChange): void {
		edit();
		open?.ws.editor.onChange(change);
		saveEdit();
	}

	/** What any write to the document clears. The carry's diagnostics describe the document as
	 *  it arrived; an edit makes them history, and the schema producer speaks for it from here.
	 *  The last emit's refusal goes with them, being about the document that was in hand when
	 *  it ran. */
	function edit(): void {
		edited = true;
		missed = undefined;
		swapped = undefined;
		badLink = undefined;
		badFile = undefined;
		badImage = undefined;
		if (carried.length) carried = [];
		if (unemitted.length) unemitted = [];
		surfaced = undefined;
		refusedVerb = undefined;
	}

	/** Save the reader's write; the document's first one keeps it. A page that keeps nothing
	 *  notes it as not downloaded. */
	function saveEdit(): void {
		if (!stores) {
			edits++;
			if (picked && !loose.includes(picked.name)) loose = [...loose, picked.name];
			return;
		}
		if (readOnly) return;
		if (kept || making) saveSoon();
		else void keep();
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
		else if (err.code === 'image-refused')
			badImage = err.cause instanceof Refused ? err.cause.message : 'The image wasn’t added.';
	}

	function handlePreviewError(err: EditorError): void {
		handleSurfaceError(err);
		open?.ws.preview.onError(err);
	}

	onMount(() => {
		void boot();

		// The repack signal: the dev server's socket where there is one, the loop's stream
		// otherwise. A deployed page has neither, and nothing to repack.
		const hot = import.meta.hot;
		hot?.on(REPACKED, reload);
		const unfollow = hot ? undefined : followRepacks(() => void reload());

		return () => {
			gone = true;
			hot?.off(REPACKED, reload);
			unfollow?.();
			const at = open;
			open = undefined;
			if (at) void at.ws.dispose().then(() => at.doc.free());
		};
	});
</script>

<svelte:window
	onbeforeunload={beforeUnload}
	onpagehide={saveNow}
	onhashchange={() => !author && void openLink()}
	onkeydown={printKey}
	ondragover={dragOver}
	ondropcapture={(e) => dropping(e, true)}
	ondrop={(e) => dropping(e, false)}
/>
<svelte:document onvisibilitychange={hidden} />

{#snippet unopened(why: 'expired' | 'unopened')}
	<span class="qm-status qm-status-error" data-testid="bad-link"
		>{why === 'expired'
			? 'That link has expired. Ask for a new one.'
			: 'That link didn’t open.'}</span
	>
{/snippet}

<div class="qm-workspace">
	<header class="qm-bar qm-head head">
		<!-- One head for both presets, one row at every width. Wide, it reads the documents
		     toggle, the site, the document, then the page's verbs at the line's end. Narrow, the document is the
		     title, and the pane switch and the actions menu take the end: the site's name and
		     every verb move into the menu, so the form starts under one band. The author's head is
		     the app's, its picker standing where the form's crumb does and its instruments
		     among the verbs. -->
		{#if stores}
			<button
				class="qm-icon docs"
				type="button"
				aria-label="Documents"
				aria-controls="documents"
				aria-expanded={drawerOpen}
				bind:this={docsToggle}
				title="Documents"
				data-testid="documents"
				onclick={toggleDrawer}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
			</button>
		{/if}
		<div class="site">
			{#if site}
				<h1 class="name" data-testid="site-name" title={site.description}>{site.name}</h1>
			{/if}
		</div>
		<div class={['titled', { named: kept ? kept.name : sentName }]}>
			{#if catalog && (author || !stores)}
				<Picker
					{catalog}
					{picked}
					{labelOf}
					refs={author}
					crumb={stores}
					disabled={busy}
					onPick={chose}
				/>
			{/if}
			{#if stores && picked}
				<!-- The document is the head's title, its form a crumb before it once it has a name of
				     its own. Until then the form's name is the title, there to type over. -->
				{#if author}
					<span class="sep" aria-hidden="true">/</span>
				{:else if kept?.name || sentName}
					<span class="form crumb">{labelOf(picked.name)}</span>
					<span class="sep" aria-hidden="true">/</span>
				{/if}
				<input
					class="doc-name"
					aria-label="Document name"
					data-testid="doc-name"
					data-kept={kept ? '' : undefined}
					value={kept?.name ?? sentName ?? ''}
					placeholder={labelOf(picked.name)}
					disabled={readOnly}
					onchange={(e) => rename(e.currentTarget.value)}
					onkeydown={nameKey}
				/>
			{/if}
		</div>
		<!-- Standing, as every live region here is: one inserted with its words may go unheard. -->
		<span class={['state', { opening: busy }]} role="status">
			{#if phase.kind === 'booting'}
				<span class="qm-status" data-testid="phase">Opening…</span>
			{:else if phase.kind === 'opening'}
				<span class="qm-status" data-testid="phase">Opening{author ? ` ${phase.ref}` : ''}…</span>
			{:else if phase.kind === 'failed' && held}
				<!-- The document is not gone with the quill that would not open: it waits as text
				     for the repack that fixes it. -->
				<span class="qm-status" data-testid="held">Document held</span>
			{:else if readOnly}
				{#if badLink}{@render unopened(badLink)}{/if}
				<span class="qm-status">Open in another tab</span>
				<button class="qm-control chip" type="button" data-testid="edit-here" onclick={editHere}
					>Edit here</button
				>
			{:else if unsaved}
				<span class="qm-status qm-status-error" data-testid="unsaved"
					>{unsaved.id === onScreen ? 'Not saved.' : `“${nameOf(unsaved)}” is not saved.`} This browser
					is out of space or blocking storage. {unsaved.id === onScreen
						? 'Download an editable copy to keep it.'
						: 'Open it and download an editable copy to keep it.'}</span
				>
			{:else if badImage}
				<span class="qm-status qm-status-error" data-testid="bad-image">{badImage}</span>
			{:else if badFile}
				<span class="qm-status qm-status-error" data-testid="bad-file">{badFile}</span>
			{:else if asSent}
				<span class="qm-status">Your edited copy</span>
				<button class="qm-control chip" type="button" data-testid="as-sent" onclick={openAsSent}
					>Open original</button
				>
			{:else if badLink}
				{@render unopened(badLink)}
			{:else if missed !== undefined}
				<!-- A sentence rather than a state word: the link the reader followed is the
				     news, and the form on screen is not the one it named. -->
				<span class="qm-status" data-testid="missed"
					>{author
						? `No quill named “${missed}” is here, so the first one is open.`
						: 'That template isn’t available here.'}</span
				>
			{:else if swapped !== undefined}
				<span class="qm-status" data-testid="swapped"
					>{author
						? `No quill “${swapped.asked}” is here, so version ${swapped.opened} is open.`
						: `Opened in the newest version, ${swapped.opened}.`}</span
				>
			{:else if repacked && open && open.carry.how !== 'seeded' && open.carry.how !== 'example'}
				<!-- An open session says so by painting the page, so the only word here is
				     what a repack did to the document that was already in hand. -->
				<span class="qm-status" data-testid="phase"
					>Repacked · document {open.carry.how === 'reseeded' ? 'reseeded' : 'carried'}</span
				>
			{/if}
		</span>
		{#if open && !formless && touch.current}
			<div class="history" role="group" aria-label="History">
				<!-- Live while either way is, since a hold on it reaches both. A press on
				     either leaves the focus, and a phone's keyboard, where it was. -->
				<button
					class="qm-icon"
					type="button"
					aria-label="Undo"
					title="Undo"
					aria-keyshortcuts="Meta+Z Control+Z"
					aria-disabled={!history.canUndo}
					data-testid="history-undo"
					popovertarget="history-redo"
					disabled={!history.canUndo && !history.canRedo}
					onpointerdown={pressUndo}
					onpointerup={liftUndo}
					onpointercancel={() => clearTimeout(pressing)}
					onmousedown={(e) => e.preventDefault()}
					oncontextmenu={(e) => e.preventDefault()}
					onclick={tapUndo}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg
					>
				</button>
				<button
					class="qm-icon"
					type="button"
					aria-label="Redo"
					title="Redo"
					aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z"
					data-testid="history-redo"
					id="history-redo"
					popover="auto"
					bind:this={redo}
					ontoggle={placeRedo}
					disabled={!history.canRedo}
					onpointerdown={(e) => e.preventDefault()}
					onmousedown={(e) => e.preventDefault()}
					onclick={() => step('redo')}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg
					>
				</button>
			</div>
		{/if}
		{#if writes && open}
			<!-- Narrow, the file the page is for stays one press away beside the finished page. -->
			<button
				class={['qm-icon get', { shown: shown === 2 }]}
				type="button"
				aria-label="Download PDF"
				title="Download PDF"
				data-testid="download-narrow"
				disabled={!live?.session}
				onclick={() => void download('pdf')}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"
					><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" /></svg
				>
			</button>
		{/if}
		{#if open}
			<!-- The preset draws this only under its threshold, where the split shows one
			     track. One switch rather than two segments, so neither icon is a dead target:
			     a tap anywhere flips the pane, and the thumb says which is open. -->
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
							><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" /><path
								d="M14.5 5.5l3 3"
							/></svg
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
		<!-- The verbs: inline where the head has the room, and a menu under the ⋯ where it
		     does not. One list either way, so a control has one place in the markup. -->
		<button
			class="qm-icon qm-more"
			type="button"
			popovertarget="actions"
			aria-label="More"
			title="More"
			data-testid="more"
		>
			<svg viewBox="0 0 24 24" aria-hidden="true"
				><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle
					cx="19"
					cy="12"
					r="1.5"
				/></svg
			>
		</button>
		<div class="qm-menu" id="actions" popover="auto" bind:this={menu} ontoggle={opened}>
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
					class="qm-control"
					type="button"
					data-testid="examples"
					aria-pressed={examples}
					disabled={busy}
					onclick={() => act(toggleExamples)}>Examples</button
				>
				<!-- The document's two doors. The source goes
				     both ways through the panel; the file goes one way and needs none, so the
				     press is the whole of it. -->
				<button
					class="qm-control"
					type="button"
					data-testid="edit-source"
					disabled={!carrying || readOnly}
					onclick={() => act(openSource)}>Edit source</button
				>
			{/if}
			{#if writes}
				<button
					class="qm-control print"
					type="button"
					data-testid="print"
					disabled={!live?.session}
					onclick={() => act(printPdf)}>Print</button
				>
				<!-- What the page is for, so the one filled button on it, and the formats past
				     it under its caret: a list under the caret where the head is wide, rows of
				     the menu where it is not. -->
				<div class={['download', { 'qm-pair': past }]}>
					<button
						class="qm-control qm-lead"
						type="button"
						data-testid="download-doc"
						disabled={!live?.session}
						onclick={() => act(() => download('pdf'))}>Download PDF</button
					>
					{#if past}
						<button
							class="qm-control qm-lead qm-caret"
							type="button"
							popovertarget="formats"
							aria-label="More formats"
							title="More formats"
							data-testid="formats"
							disabled={!live?.session && !(keeps && open)}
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
							{#if words}
								<button
									class="qm-control"
									type="button"
									data-testid="download-word"
									disabled={!live?.session}
									onclick={() => formatAct(() => download('docx'))}>Download Word</button
								>
							{/if}
							{#if keeps}
								<button
									class="qm-control"
									type="button"
									data-testid="save-file"
									disabled={!open}
									onclick={() => formatAct(saveFile)}>Download editable copy</button
								>
							{/if}
						</div>
					{/if}
				</div>
			{:else}
				{#if words}
					<button
						class="qm-control qm-lead"
						type="button"
						data-testid="download-word"
						disabled={!live?.session}
						onclick={() => act(() => download('docx'))}>Download Word</button
					>
				{/if}
				{#if keeps}
					<button
						class="qm-control"
						type="button"
						data-testid="save-file"
						disabled={!open}
						onclick={() => act(saveFile)}>Download editable copy</button
					>
				{/if}
			{/if}
			{#if links.length > 0}
				<!-- The deployer's links, past the verbs and parted from them by a rule. -->
				<nav class="links" aria-label="Links" data-testid="links">
					{#each links as link (link.href)}
						<a href={link.href} target="_blank" rel="noopener">{link.label}</a>
					{/each}
				</nav>
			{/if}
		</div>
	</header>

	{#if open}
		<!-- Both surfaces bind their handles once, on mount: `mount()` clears `open`
		     and waits a tick before freeing anything, so a new session arrives as a
		     remount of this block rather than as a prop swap the preview would
		     refuse to rebind. -->
		<main class="body">
			{#if drawerOpen}
				<Drawer
					docs={shelf}
					current={onScreen}
					{forms}
					{nameOf}
					{labelOf}
					onOpen={openKept}
					onDuplicate={duplicate}
					onDelete={trash}
					onNew={startNew}
					onOpenFile={(file) => void openFile(file)}
					onClose={closeDrawer}
				/>
			{/if}
			<div class="qm-split qm-seam panes" data-qm-show={shown}>
				<section
					class="pane"
					aria-label="Editor"
					tabindex="-1"
					inert={readOnly}
					bind:this={editorPane}
				>
					{#if formless}
						<!-- An empty card says nothing, so the room it took names the file the form
						     is drawn from and what to write there. -->
						<div class="formless">
							<div class="qm-panel qm-measure note" data-testid="formless">
								<p>
									This template is empty because <code>Quill.yaml</code> declares no field and no body
									for it.
								</p>
								{#if author}
									<p>
										Add fields under <code>schema.document.fields</code> in <code>Quill.yaml</code>;
										<code>quillmark serve --watch</code>
										repacks on save.
										<a
											href="https://quillmark.dev/quills/wrapping-typst-templates/"
											target="_blank"
											rel="noreferrer">Wrapping a Typst template</a
										>
										walks through it, and so does
										<code>npx quillmark docs wrapping-typst-templates</code>.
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
							onFocusLeave={() => open?.ws.editor.onFocusLeave()}
							onCaretMove={open.ws.editor.onCaretMove}
							onChange={handleChange}
							onHistory={touch.current ? (can) => (history = can) : undefined}
							onError={handleSurfaceError}
							onFieldErrors={(fields) => (marked = fields)}
							{fonts}
							{fontLabels}
							attachments={images}
							beside={() => previewPane}
						/>
					{/if}
				</section>
				<section class="pane" aria-label="Preview" bind:this={previewPane}>
					<div class="qm-sheet">
						<div role="status">
							{#if halt}
								<div class="qm-strip" data-testid="stalled">
									{#if halt.field}
										<button type="button" data-testid="fix" onclick={fixNext}>{halt.said}</button>
									{:else}
										<span>{halt.said}</span>
									{/if}
									{#if halt.at}
										<span class="qm-readout">{halt.at}</span>
									{/if}
									{#if halt.message}<span class="qm-status">{halt.message}</span>{/if}
									{#if halt.again}
										<button type="button" data-testid="again" onclick={tryAgain}>Try again</button>
									{/if}
								</div>
							{/if}
						</div>
						{#if live?.session}
							<Preview
								bind:this={previewRef}
								session={live.session}
								onPick={handlePick}
								onError={handlePreviewError}
							/>
						{:else if live?.status === 'opening'}
							<div
								class="loading"
								role="progressbar"
								aria-label="Loading the preview"
								data-testid="loading"
							></div>
						{/if}
					</div>
				</section>
			</div>
		</main>
	{:else}
		<!-- No quill materialized, so there is no schema to draw a document against: the room
		     the panes had says why, the message where the paint would be and the line of
		     source it failed at under it. -->
		<main class="vacant">
			<div role="status">
				{#if unopenedFor}<p class="reason" data-testid="unloaded">{unopenedFor}</p>{/if}
			</div>
			{#if unopenedFor}
				<button class="qm-control" type="button" data-testid="again" onclick={tryAgain}
					>Try again</button
				>
			{/if}
			{#if phase.kind === 'failed' && (author || phase.own)}
				<p class={['reason', { lines: phase.message.includes('\n') }]} data-testid="reason">
					{phase.message}
				</p>
				{#if author && placed?.location}
					<!-- A `Quill.yaml` mid-edit is what lands here, and the line it failed at is
					     what the author does next. -->
					<span class="qm-readout" data-testid="reason-at">{placeOf(placed.location)}</span>
				{/if}
			{/if}
		</main>
	{/if}
</div>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- The handlers hold the toast while it is in use and add no interaction. -->
<div
	class="toasts"
	role="status"
	onpointerenter={() => (toastHeld = true)}
	onpointerleave={() => (toastHeld = false)}
	onfocusin={() => (toastHeld = true)}
	onfocusout={() => (toastHeld = false)}
>
	{#if said}
		<div class="toast" data-testid="toast">
			<span>{said.text}</span>
			{#if said.offer}
				{@const { offer } = said}
				<button
					type="button"
					data-testid="toast-act"
					onclick={() => {
						// Read before the toast goes, and its offer with it.
						const { run } = offer;
						said = undefined;
						toastHeld = false;
						void run();
					}}>{offer.name}</button
				>
			{/if}
		</div>
	{/if}
	{#if undone}
		<div class="toast" data-testid="undo-toast">
			<span>“{nameOf(undone)}” deleted</span>
			<button type="button" data-testid="undo" onclick={undo}>Undo</button>
		</div>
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
	/* The shell's shape is the preset's, and so is its head: the pinned bands, the head's
	   plate, depth and rule, the pane switch, the verbs' row and menu and the split
	   download (THEMING §"The head, if you are building a tool"). What is here is what
	   the page's head holds: the site, the document's name, the phase, and how the narrow
	   head lays them out. */

	/* The site, as the page's one heading, drawn as meta: its name at the label rung and
	   the sentence under it, both in the meta ink, so the document's name is the line's one
	   title. The block yields first, its sentence truncating, so the picker and the verbs
	   keep the line. A rule after it parts the site from the form, as a crumb's separator
	   would. */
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
		font-size: var(--qmh-text-label);
		font-weight: var(--qmh-weight-mid);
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

	.whose {
		display: none;
	}

	.links {
		display: flex;
		align-items: center;
		gap: var(--qmh-space-4);
		margin-inline-start: var(--qmh-space-2);
		padding-inline-start: var(--qmh-space-4);
		border-inline-start: var(--qmh-border-width) solid var(--qmh-border);
	}

	/* The document's name, with its form as a crumb before it. An unnamed document goes by its
	   form's name, in the placeholder, and has no crumb. */
	.titled {
		display: flex;
		align-items: center;
		gap: var(--qmh-space);
		flex: 0 1 auto;
		min-width: 0;
	}

	.form {
		flex: 0 1 auto;
		min-width: 0;
		padding-inline: var(--qmh-space);
		font-weight: var(--qmh-weight-strong);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.form.crumb {
		flex: 0 0 auto;
		font-weight: inherit;
		color: var(--qmh-ink-meta);
	}

	.sep {
		color: var(--qmh-ink-meta);
	}

	.doc-name {
		box-sizing: border-box;
		flex: 0 1 auto;
		field-sizing: content;
		min-inline-size: var(--st-name-least);
		max-inline-size: var(--st-name);
		padding: var(--qmh-space-half) var(--qmh-space);
		border: var(--qmh-border-width) solid transparent;
		border-radius: var(--qmh-radius);
		background: none;
		color: var(--qmh-ink);
		font: inherit;
		font-weight: var(--qmh-weight-strong);
		text-overflow: ellipsis;
	}

	.doc-name::placeholder {
		opacity: 1;
		color: var(--qmh-ink);
	}

	.doc-name:hover,
	.doc-name:focus {
		border-color: var(--qmh-border);
	}

	/* A verb the state offers stands as the head's verbs do. */
	.chip {
		min-block-size: var(--qmh-control);
		padding-inline: var(--qmh-space-3);
		font-weight: var(--qmh-weight-mid);
		white-space: nowrap;
		background: var(--qmh-surface);
	}

	.chip:hover {
		background: var(--qmh-surface-hover);
	}

	.history {
		display: flex;
		flex: none;
	}

	/* A hold on undo is redo's, not the platform's selection, callout or scroll. */
	.history > [data-testid='history-undo'] {
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}

	.history > [aria-disabled='true']:not(:disabled) {
		opacity: 0.3;
	}

	/* Every popover default taken back, so it stands in the row. */
	.history > [popover] {
		position: static;
		inset: auto;
		margin: 0;
	}

	.get {
		display: none;
	}

	/* Download with nothing under a caret is a pair of one. */
	.download {
		display: flex;
	}

	.toasts {
		position: fixed;
		inset-block-end: var(--qmh-space-4);
		inset-inline-start: 50%;
		translate: -50% 0;
		z-index: 3;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--qmh-space-2);
	}

	.toast {
		inline-size: max-content;
		max-inline-size: calc(100vw - 2 * var(--qmh-space-4));
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--qmh-space-3);
		padding: var(--qmh-space-2) var(--qmh-space-4);
		border: var(--qmh-border-width) solid var(--qmh-raised-border);
		border-radius: 999px;
		background: var(--qmh-raised);
		color: var(--qmh-ink);
		font-size: var(--qmh-text-label);
		box-shadow: var(--qmh-float);
	}

	.toast:has(button) {
		padding-block: var(--qmh-space);
		padding-inline-end: var(--qmh-space);
	}

	.toast button {
		min-block-size: var(--qmh-row);
		padding: 0 var(--qmh-space-2);
		border: 0;
		border-radius: 999px;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: var(--qmh-weight-mid);
		cursor: pointer;
	}

	.toast button:hover {
		background: var(--qmh-raised-hover);
	}

	/* Beside the tools, in the meta ink: a fact about the build, read once and not
	   watched. */
	.engine {
		color: var(--qmh-ink-meta);
		white-space: nowrap;
	}

	/* Narrow, as the preset's threshold is: the site's block goes to the screen reader
	   and the menu, the form's picker is the title, and the switch and the ⋯ end the
	   line. A notice drops to a line of its own under it, which is rare. */
	@media (width < 50rem), (height < 30rem) {
		.head {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto auto;
		}

		.head:has(.history) {
			grid-template-columns: minmax(0, 1fr) auto auto auto;
		}

		.site {
			position: absolute;
			inline-size: 1px;
			block-size: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.head:has(.docs) {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
		}

		.head:has(.docs):has(.history) {
			grid-template-columns: auto minmax(0, 1fr) auto auto auto;
		}

		.head:has(.get.shown) {
			grid-template-columns: minmax(0, 1fr) auto auto auto;
		}

		.head:has(.docs):has(.get.shown) {
			grid-template-columns: auto minmax(0, 1fr) auto auto auto;
		}

		/* The finished page takes the download in the arrows' place: there is nothing to undo on it. */
		.head:has(.get.shown) > .history {
			display: none;
		}

		.history > [popover] {
			position: fixed;
			margin-block-start: var(--qmh-space);
			inline-size: var(--qmh-tap);
			block-size: var(--qmh-tap);
			border: var(--qmh-border-width) solid var(--qmh-raised-border);
			background: var(--qmh-raised);
			box-shadow: var(--qmh-float);
		}

		.history > [popover]:not(:popover-open) {
			display: none;
		}

		/* The arrow dims, not the plate it stands on. */
		.history > [popover]:disabled {
			opacity: 1;
		}

		.history > [popover]:disabled svg {
			opacity: 0.3;
		}

		.get.shown {
			display: grid;
		}

		.head > .qm-more {
			grid-column: -2;
		}

		/* The menu leads with the file, then paper. */
		.print {
			order: 1;
		}

		.download {
			display: contents;
		}

		/* A named document's name is the title here, and its crumb goes; an unnamed one keeps
		   the form before its day. */
		.named > .form.crumb,
		.sep {
			display: none;
		}

		/* The author's crumb goes with the room for it: New in the drawer chooses the form. */
		.titled:has(> .doc-name) > :global(.picker) {
			display: none;
		}

		.form.crumb {
			flex: 0 1 auto;
		}

		.form,
		.doc-name {
			font-size: var(--qmh-text-title);
		}

		.doc-name {
			max-inline-size: 100%;
		}

		/* The field is a tap target; the sender's name is text. */
		.doc-name {
			min-block-size: var(--qmh-tap);
		}

		.state {
			order: 1;
			grid-column: 1 / -1;
			justify-content: flex-start;
			padding-inline: var(--qmh-space-2);
		}

		/* An open says so where the title goes, so the head keeps one row through it. */
		.titled:has(+ .opening),
		.opening {
			grid-row: 1;
			grid-column: 1;
		}

		.docs ~ .titled:has(+ .opening),
		.docs ~ .opening {
			grid-column: 2;
		}

		.titled:has(+ .opening) {
			visibility: hidden;
		}

		.opening {
			padding-inline: var(--qmh-space);
		}

		.opening > .qm-status {
			font-size: var(--qmh-text-title);
		}

		/* Out of the grid, so it takes no row, and still a region a reader hears fill. */
		.state:empty {
			position: absolute;
		}

		.links {
			order: 2;
			flex-direction: column;
			align-items: stretch;
			gap: 0;
			margin: var(--qmh-space) 0 0;
			padding: var(--qmh-space) 0 0;
			border-inline-start: 0;
			border-block-start: var(--qmh-border-width) solid var(--qmh-border);
		}

		.links > a {
			display: flex;
			align-items: center;
			min-block-size: var(--qmh-tap);
			padding-inline: var(--qmh-space-3);
		}

		/* The menu is where a narrow head keeps the site's name. */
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
	}

	/* The workspace's body band: the split, taking everything the head leaves. */
	.body {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	/* The split's tracks are the preset's, and so is the seam they meet at: the page spends
	   the screen on the two mounts, so the panes run to the viewport's edges at a hairline,
	   where a gap and a frame apiece would draw two cards on a page. */
	.panes {
		flex: 1 1 0;
	}

	/* The preview's wait, held back so an open that is quick shows none. */
	.loading {
		display: grid;
		place-items: center;
		background: var(--qmh-page);
	}

	.loading::after {
		content: '';
		inline-size: calc(var(--qmh-space) * 6);
		block-size: calc(var(--qmh-space) * 6);
		box-sizing: border-box;
		border: 2px solid var(--qmh-border);
		border-block-start-color: var(--qmh-ink-meta);
		border-radius: 50%;
		animation:
			loading-in var(--qmh-duration) 300ms backwards,
			loading-turn 900ms linear infinite;
	}

	@keyframes loading-in {
		from {
			opacity: 0;
		}
	}

	@keyframes loading-turn {
		to {
			rotate: 1turn;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.loading::after {
			animation-duration: var(--qmh-duration), 4s;
		}
	}

	/* Inside its edge, which is the split's to clip at, and over the editor that fills it. */
	.pane:focus-visible {
		position: relative;
		outline: none;
	}

	.pane:focus-visible::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 1;
		outline: var(--qmh-ring);
		outline-offset: calc(-1 * var(--qmh-ring-width));
		pointer-events: none;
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

	/* A message of several lines is a compiler's, its source excerpt and caret laid out in
	   columns, so its lines and their columns are kept. */
	.reason.lines {
		max-width: none;
		font-family: var(--qmh-font-mono);
		font-size: var(--qmh-text-label);
		line-height: var(--qmh-leading-tight);
		white-space: pre-wrap;
	}
</style>

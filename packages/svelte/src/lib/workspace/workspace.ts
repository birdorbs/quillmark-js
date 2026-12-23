// The glue every shell over the two surfaces writes, packaged as one opt-in policy over one
// document. Framework-free: the surfaces are reached through getters, and the host renders
// from the state it is handed.
import {
	isQuillmarkError,
	type Artifact,
	type ChangeSet,
	type Diagnostic,
	type Attachments,
	type Document,
	type LiveSession,
	type OutputFormat,
	type Quill,
	type RenderResult
} from '@quillmark/wasm';
import {
	cardOfPath,
	enclosing,
	pathOnCard,
	type DocPath,
	type Landing,
	type Place
} from '../core/address.js';
import type { AttachmentStore } from '../core/codec/images.js';
import { errorMessage, reportError, type EditorError } from '../core/errors.js';
import { take, type Awaitable, type PreviewSession } from '../core/session.js';
import type { ReviewDrawn, ReviewProjection } from '../visual/review.js';
import type { ActiveLeaf, CardOp, EditorChange } from '../visual/signals.js';
import { isBackendTrap } from './trap.js';

const SETTLE_MS = 120;
/** How long a compile waits on the attachment store before it goes ahead without a picture. */
const STORE_MS = 300;

/** The editor verbs the workspace calls: a mounted `<VisualEditor>` carries them. */
export interface WorkspaceEditor {
	setCaret(at: Landing): unknown;
	/** Writes the open review into a copy for the preview to compile. Without it, the preview
	 *  compiles the document whatever the review holds. */
	projectReview?(target: Document): ReviewProjection;
	/** Brings a review item to the reader, for a pick on what only the projection holds. */
	revealReview?(id: string): unknown;
}

/** The preview verbs the workspace calls: a mounted `<Preview>` and a `PreviewController` carry
 *  them. */
export interface WorkspacePreview {
	refresh(change: ChangeSet): void;
	focusPosition(at: Place): void;
	endFollow(): void;
	/** Follows the active field where it reports no caret, `'recompile'` once the edit it holds is
	 *  on the page. Without it, the page follows carets alone. */
	followField?(field: DocPath, from?: 'now' | 'recompile'): void;
	/** Marks the active field's place on the page. Without it, the page carries no mark. */
	markField?(field: DocPath | undefined): unknown;
}

/** What the workspace asks of an engine: an `Engine` opens a `LiveSession`, a `WorkerEngine` a
 *  `WorkerSession`. */
export interface WorkspaceEngine<S extends PreviewSession = LiveSession> {
	supportedFormats(quill: Quill): Promise<OutputFormat[]>;
	open(quill: Quill, doc: Document, today?: string, attachments?: Attachments): Promise<S>;
}

export interface WorkspaceOptions<S extends PreviewSession = LiveSession> {
	/** The engine the session opens on. A promise is awaited by the open, so the editor need not
	 *  wait on it. A `WorkerEngine` compiles and paints off the page's thread. */
	engine: WorkspaceEngine<S> | Promise<WorkspaceEngine<S>>;
	/** Borrowed: the workspace frees neither the quill nor the document. */
	quill: Quill;
	doc: Document;
	/** The mounted editor, or `undefined` while none is. */
	editor: () => WorkspaceEditor | undefined;
	/** The mounted preview, or `undefined` while none is: a preview mounts once a session
	 *  stands. */
	preview: () => WorkspacePreview | undefined;
	/** The host's own diagnostics, merged into {@link WorkspaceState.diagnostics} at each state
	 *  change. Re-read on the next one, so a host whose list changes outside an edit calls
	 *  `wrote(true)`. */
	diagnostics?: () => readonly Diagnostic[];
	/** Where the document's images live: the editor's `attachments`. The session opens with the
	 *  bytes under each key the document names, and takes each key an edit names first before it
	 *  compiles the edit. A picture the store is slow to answer holds neither back for long: the
	 *  page is drawn without it, and again once it arrives. */
	attachments?: AttachmentStore;
	/** Called with the new state on every change. Not called at creation: read `state` then. */
	onState?: (state: WorkspaceState<S>) => void;
}

export type WorkspaceStatus =
	/** No session yet: the open is in flight. */
	| 'opening'
	/** The session stands and the last compile took the document. */
	| 'ready'
	/** The engine refused the last open or compile; `refused` says with what. A session that
	 *  stands still paints its last good compile. */
	| 'refused'
	/** The preview could not paint a page, until the next edit. */
	| 'paint-failed'
	/** The render build trapped, in this workspace or another in the process: there is no session
	 *  and nothing compiles again until the page reloads. Editing continues. */
	| 'trapped';

export interface WorkspaceState<S extends PreviewSession = LiveSession> {
	/** The session this workspace opened, until it is disposed. Mount the preview over it. */
	session: S | undefined;
	status: WorkspaceStatus;
	/** Every producer's diagnostics, deduplicated, for the editor's `diagnostics` prop: what was
	 *  refused, the schema's verdict, the compile's warnings, then the host's own. */
	diagnostics: Diagnostic[];
	/** What the engine refused the last open or compile with; empty while it compiles. */
	refused: Diagnostic[];
	/** What the quill's backend emits, once the engine is in hand. */
	formats: OutputFormat[];
	/** What the preview shows of the editor's open review: `none` open, the projection with every
	 *  open proposal taken (`shown`), or the document because the projection did not compile
	 *  (`failed`). */
	review: 'none' | 'shown' | 'failed';
}

export interface Workspace<S extends PreviewSession = LiveSession> {
	readonly state: WorkspaceState<S>;
	/** What the editor mounts over: the options' own handles. */
	readonly quill: Quill;
	readonly doc: Document;
	/** Handlers for `<VisualEditor>`, to spread onto it or call from the host's own. */
	readonly editor: {
		readonly onChange: (change: EditorChange) => void;
		readonly onCaretMove: (at: Place) => void;
		readonly onActiveLeafChange: (active?: ActiveLeaf) => void;
		readonly onFocusLeave: () => void;
		readonly onReviewDrawn: (drawn: ReviewDrawn) => void;
	};
	/** Handlers for `<Preview>`, to spread onto it or call from the host's own. */
	readonly preview: {
		readonly onPick: (at: Landing) => void;
		readonly onError: (err: EditorError) => void;
	};
	/** The host wrote to the document itself: `structural` compiles at once, as a card operation
	 *  does, and otherwise the compile debounces as a keystroke's. */
	wrote(structural?: boolean): void;
	/** Run the pending compile now; with none pending, nothing. Resolves once the page is
	 *  current, the open in flight included. */
	flush(): Promise<void>;
	/**
	 * The document in hand as a file, never an unaccepted proposal, once the pending compile has
	 * run and the open in flight landed. `undefined` where the document does not compile, which
	 * `state` says why, or the workspace is disposed or trapped. A render the engine refuses
	 * throws.
	 */
	render(format: OutputFormat): Promise<Artifact | undefined>;
	/**
	 * Cancel the pending compile, hand `onState` a state with no session, await `unmounted` so the
	 * host's surfaces go first, then free the session this workspace opened. Every call after is a
	 * no-op.
	 */
	dispose(unmounted?: () => Promise<void>): Promise<void>;
}

/** What makes two diagnostics the same one: one message at two lines of a plate is two. */
const keyOf = (d: Diagnostic): string =>
	[
		d.severity,
		d.code ?? '',
		d.path ?? '',
		d.location ? `${d.location.file}:${d.location.line}:${d.location.column}` : '',
		d.message
	].join(' ');

/** Whether `path` is `field` or a place inside it. */
function within(path: DocPath, field: DocPath): boolean {
	for (let at: DocPath | undefined = path; at; at = enclosing(at)) if (at === field) return true;
	return false;
}

/** The index `card` has once `op` is done, `card` not being the one it removes. */
function indexAfter(op: CardOp, card: number): number {
	if (op.op === 'insert') return op.at <= card ? card + 1 : card;
	if (op.op === 'remove') return op.at < card ? card - 1 : card;
	if (op.from === card) return op.to;
	if (op.from < card && card <= op.to) return card - 1;
	if (op.to <= card && card < op.from) return card + 1;
	return card;
}

function merge(sources: readonly (readonly Diagnostic[])[]): Diagnostic[] {
	const seen = new Map<string, Diagnostic>();
	for (const diags of sources)
		for (const diag of diags) {
			const k = keyOf(diag);
			if (!seen.has(k)) seen.set(k, diag);
		}
	return [...seen.values()];
}

function diagnosticsOf(err: unknown): Diagnostic[] {
	if (isQuillmarkError(err) && err.diagnostics.length > 0) return err.diagnostics;
	return [{ severity: 'error', message: errorMessage(err) }];
}

function freeQuietly(session: PreviewSession | undefined): void {
	try {
		session?.free();
	} catch {
		// A trapped build may refuse the free; the reload reclaims it.
	}
}

const SAME: ReviewProjection = { ids: [], toProjection: (at) => at, toLive: (at) => at };

/**
 * One document's shell: it opens the session behind the mounted editor, compiles each edit (a
 * card operation at once, typing once 120 ms pass without another), merges the diagnostics for
 * the editor, links the caret and the page both ways, and compiles an open review for the
 * preview alone.
 *
 * One workspace is one document: a host opens another by disposing this one and creating the
 * next. It frees only the session it opened. The document and the quill stay the host's to free,
 * after {@link Workspace.dispose} resolves, and so do storage, the choice of quill and the review
 * list.
 *
 * ```ts
 * const ws = createWorkspace({
 * 	engine,
 * 	quill,
 * 	doc,
 * 	editor: () => editor,
 * 	preview: () => preview,
 * 	onState: (next) => (now = next)
 * });
 * onDestroy(() => ws.dispose(tick).then(() => doc.free()));
 * ```
 */
export function createWorkspace<S extends PreviewSession = LiveSession>(
	opts: WorkspaceOptions<S>
): Workspace<S> {
	const { quill, doc } = opts;

	let session: S | undefined;
	let refused: Diagnostic[] = [];
	let formats: OutputFormat[] = [];
	let paintFailed = false;
	let trapped = false;
	let disposed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let opening: Promise<void> | undefined;
	/** Whether an edit landed after the open in flight read the document. */
	let behind = false;
	/** The open review items as one key, so a report that changes none compiles nothing. */
	let reviewing = '';
	/** The map between the document's places and those of what the session last compiled. */
	let projection = SAME;
	let review: WorkspaceState['review'] = 'none';
	/** The field the focus is in, as the document names it. */
	let active: DocPath | undefined;
	/** The last click on the page, while it is still landing in the editor. */
	let landing: object | undefined;
	/** Bring `field` into view on the page. */
	function follow(field: DocPath | undefined, from: 'now' | 'recompile'): void {
		const shown = field && projection.toProjection(field);
		if (shown) opts.preview()?.followField?.(shown, from);
	}
	function land(editor: WorkspaceEditor, at: Landing): Awaitable<unknown> {
		const mine = (landing = {});
		const landed = (): void => {
			if (landing === mine) landing = undefined;
		};
		return take<unknown, void>(
			() => editor.setCaret(at) as Awaitable<unknown>,
			landed,
			(err) => {
				landed();
				throw err;
			}
		);
	}
	/** Bring what an edit changed into view once it is on the page, where no caret does. The focus
	 *  names the row an array's edit was made in, unless the edit is to another field: an undo, or a
	 *  box that commits as it loses the focus. */
	function followChange({ source, op, path }: EditorChange): void {
		if (source !== 'structure')
			return follow(
				active && path && within(active, path) ? active : (path ?? active),
				'recompile'
			);
		if (!op) return;
		reindex(op);
		const preview = opts.preview();
		preview?.endFollow();
		preview?.markField?.(active && projection.toProjection(active));
		if (op.op !== 'remove') follow(path, 'recompile');
	}
	/** The active field under the index its card has after `op`; none once its card is gone. */
	function reindex(op: CardOp): void {
		if (active === undefined) return;
		const card = cardOfPath(active);
		if (card === undefined) return;
		if (op.op === 'remove' && op.at === card) active = undefined;
		else active = pathOnCard(active, indexAfter(op, card));
	}
	/** The attach in flight, which the compile it holds back waits on. */
	let supplying: Promise<void> | undefined;
	/** The compile a Worker is running, which the next one waits on. */
	let compiling: Promise<void> | undefined;
	/** Whether a compile was asked for while one ran. */
	let again = false;
	/** The pictures a compile went ahead without, each until it is on the page or missed. */
	const late = new Set<Promise<void>>();
	/** The keys the session holds bytes under, or is being handed them under now. */
	const asked = new Set<string>();
	/** The keys the store answered none for, or the session refused, since the last edit: asked
	 *  again after the next one, so a store that fills late or a refusal that passes heals. */
	const missed = new Set<string>();
	const unasked = (): string[] =>
		quill.references(doc).filter((k) => !asked.has(k) && !missed.has(k));

	/** The bytes under each key the document names that the session was never handed, of those the
	 *  store answers in time. */
	async function unheld(): Promise<Map<string, Uint8Array>> {
		const store = opts.attachments;
		const bytes = new Map<string, Uint8Array>();
		if (!store) return bytes;
		const keys = unasked();
		for (const key of keys) asked.add(key);
		let gone = false;
		const waits = keys.map(async (key) => {
			const got = await store.get(key).catch(() => undefined);
			if (!got) miss(key);
			else if (gone) await arrive(key, got);
			else bytes.set(key, got);
		});
		let patience: ReturnType<typeof setTimeout> | undefined;
		await Promise.race([
			Promise.all(waits),
			new Promise((resolve) => (patience = setTimeout(resolve, STORE_MS)))
		]);
		clearTimeout(patience);
		gone = true;
		for (const wait of waits) {
			const run: Promise<void> = wait.finally(() => late.delete(run));
			late.add(run);
		}
		return bytes;
	}

	function miss(key: string): void {
		asked.delete(key);
		missed.add(key);
	}

	/** Hand the session one picture, and the page what it redrew. */
	function attach(live: S, key: string, bytes: Uint8Array): Awaitable<void> {
		return take<ChangeSet, void>(
			() => live.attach(key, bytes),
			(change) => {
				if (live === session) opts.preview()?.refresh(change);
			},
			(err) => (isBackendTrap(err) ? trap(err) : miss(key))
		);
	}

	/** A picture the store answered after the compile that names it went ahead. */
	async function arrive(key: string, bytes: Uint8Array): Promise<void> {
		await opening;
		if (disposed || trapped || !session) return;
		const attached = attach(session, key, bytes);
		if (attached instanceof Promise) await attached;
		return compile();
	}

	const naming = (): boolean => !!opts.attachments && unasked().length > 0;

	const warnings = (): Diagnostic[] =>
		(session?.warnings ?? []).flatMap((d) => {
			if (!d.path) return [d];
			const path = projection.toLive(d.path);
			return typeof path === 'string' ? [{ ...d, path }] : [];
		});

	const snapshot = (): WorkspaceState<S> => ({
		session,
		status: trapped
			? 'trapped'
			: refused.length
				? 'refused'
				: paintFailed
					? 'paint-failed'
					: session
						? 'ready'
						: 'opening',
		diagnostics: merge([refused, quill.validate(doc), warnings(), opts.diagnostics?.() ?? []]),
		refused,
		formats,
		review
	});

	let state = snapshot();

	function emit(): void {
		try {
			state = snapshot();
		} catch (err) {
			// The session's readers throw the trap once the build has trapped elsewhere.
			if (trapped || !isBackendTrap(err)) throw err;
			return trap(err);
		}
		opts.onState?.(state);
	}

	function stop(): void {
		clearTimeout(timer);
		timer = undefined;
	}

	/** The render build is gone: drop the session for the surfaces to unmount, then free it. */
	function trap(err?: unknown): void {
		if (trapped) return;
		trapped = true;
		stop();
		if (err !== undefined) console.error('[quillmark/ui] the render build trapped', err);
		const lost = session;
		session = undefined;
		refused = [];
		paintFailed = false;
		projection = SAME;
		review = 'none';
		if (!disposed) emit();
		setTimeout(() => freeQuietly(lost), 0);
	}

	function open(): Promise<void> {
		behind = false;
		const run = (async () => {
			try {
				const engine = await opts.engine;
				formats = await engine.supportedFormats(quill);
				if (trapped) return;
				const opened = await engine.open(quill, doc, undefined, await unheld());
				if (disposed || trapped) return freeQuietly(opened);
				session = opened;
				refused = [];
			} catch (err) {
				if (disposed) return;
				if (isBackendTrap(err)) return trap(err);
				refused = diagnosticsOf(err);
				asked.clear();
			} finally {
				opening = undefined;
			}
			if (behind || (session && reviewing && opts.editor()?.projectReview)) return compile();
			emit();
		})();
		opening = run;
		return run;
	}

	/** Compile the open review into a copy of the document, freed in every path. */
	function project(live: S): Awaitable<WorkspaceState['review'] | 'over'> {
		const editor = opts.editor();
		if (!editor?.projectReview) return 'none';
		const copy = doc.clone();
		let projected: ReviewProjection | undefined;
		try {
			return take<ChangeSet | undefined, WorkspaceState['review'] | 'over'>(
				() => {
					projected = editor.projectReview!(copy);
					return projected.ids.length ? live.update(copy) : undefined;
				},
				(change) => {
					if (live !== session) return 'over';
					if (!change) return 'none';
					projection = projected!;
					review = 'shown';
					refused = [];
					opts.preview()?.refresh(change);
					emit();
					return 'shown';
				},
				(err) => {
					if (!isBackendTrap(err)) return 'failed';
					trap(err);
					return 'over';
				}
			);
		} finally {
			// The session reads the document before `update` returns, a worker one included.
			copy.free();
		}
	}

	/** Compile the document, `shows` saying what became of the open review. */
	function compileDocument(live: S, shows: WorkspaceState['review']): Awaitable<void> {
		const landed = (change?: ChangeSet): void => {
			projection = SAME;
			review = shows;
			if (change) opts.preview()?.refresh(change);
			emit();
		};
		return take<ChangeSet, void>(
			() => live.update(doc),
			(change) => {
				if (live !== session) return;
				refused = [];
				landed(change);
			},
			(err) => {
				if (isBackendTrap(err)) return trap(err);
				if (live !== session) return;
				refused = diagnosticsOf(err);
				landed();
			}
		);
	}

	/** Compile what the preview shows: the open review's projection, else the document. */
	function pass(live: S): Awaitable<void> {
		if (!reviewing) return compileDocument(live, 'none');
		return take(
			() => project(live),
			(shows) => {
				if (shows === 'none' || shows === 'failed') return compileDocument(live, shows);
			},
			(err) => {
				throw err;
			}
		);
	}

	/** Hold every compile back until `run` is over, then run the one asked for meanwhile: edits
	 *  made while a Worker compiles cost one compile between them. */
	function hold(run: Promise<unknown>): Promise<void> {
		const over = (): Promise<void> | undefined => {
			compiling = undefined;
			if (again) return compile();
		};
		compiling = run.then(over, over);
		return compiling;
	}

	function compile(): Promise<void> {
		stop();
		if (disposed || trapped) return Promise.resolve();
		if (!session) {
			if (!opening) return open();
			behind = true;
			return opening;
		}
		if (supplying) return supplying;
		if (compiling) {
			again = true;
			return compiling;
		}
		again = false;
		if (naming()) {
			const run = supply(session).finally(() => {
				if (supplying === run) supplying = undefined;
			});
			supplying = run;
			return run;
		}
		const run = pass(session);
		return run instanceof Promise ? hold(run) : Promise.resolve();
	}

	/** Hand the session the bytes an edit newly names, then compile the edit as it stands by then,
	 *  which takes in every edit that landed while the store answered. A key the session refuses
	 *  is missed until the next edit, and the keys after it are still handed. */
	async function supply(live: S): Promise<void> {
		const bytes = await unheld();
		if (disposed || trapped || live !== session) return;
		for (const [key, b] of bytes) {
			const attached = attach(live, key, b);
			if (attached instanceof Promise) await attached;
			if (disposed || trapped || live !== session) return;
		}
		supplying = undefined;
		return compile();
	}

	function wrote(structural = false): void {
		if (disposed || trapped) return;
		missed.clear();
		if (paintFailed) {
			paintFailed = false;
			emit();
		}
		if (structural) void compile();
		else {
			clearTimeout(timer);
			timer = setTimeout(() => void compile(), SETTLE_MS);
		}
	}

	async function flush(): Promise<void> {
		if (timer !== undefined) await compile();
		await opening;
		await supplying;
		await Promise.all(late);
		await compiling;
	}

	function renderOf(live: S, format: OutputFormat): Awaitable<Artifact | undefined> {
		return take<RenderResult, Artifact | undefined>(
			() => live.render({ format }),
			({ artifacts: [artifact] }) => {
				if (!artifact) throw new Error(`the ${quill.backendId} backend emitted no ${format}`);
				return artifact;
			},
			(err) => {
				if (!isBackendTrap(err)) throw err;
				trap(err);
				return undefined;
			}
		);
	}

	/** The session holds the projection: compile the document for the file, then the projection
	 *  again for the preview. A document that does not compile leaves the projection painted. */
	async function renderDocument(live: S, format: OutputFormat): Promise<Artifact | undefined> {
		let run: Awaitable<Artifact | undefined>;
		try {
			run = take<ChangeSet, Artifact | undefined>(
				() => live.update(doc),
				() => {
					again = true;
					projection = SAME;
					return renderOf(live, format);
				},
				(err) => {
					if (isBackendTrap(err)) trap(err);
					else if (live === session) {
						refused = diagnosticsOf(err);
						emit();
					}
					return undefined;
				}
			);
			if (run instanceof Promise) void hold(run);
		} finally {
			if (again && !compiling) void compile();
		}
		return run;
	}

	void open();

	return {
		get state() {
			return state;
		},
		quill,
		doc,
		editor: {
			onChange(change) {
				// Ahead of the compile, which a live session answers in this call.
				if (!disposed) followChange(change);
				wrote(change.source === 'structure');
			},
			onCaretMove(at) {
				// The reader clicked what they were looking at, so the page stays under the pointer.
				if (disposed || landing) return;
				const shown = projection.toProjection(at);
				if (shown) opts.preview()?.focusPosition(shown);
			},
			onActiveLeafChange(leaf) {
				if (disposed) return;
				active = leaf?.field;
				const preview = opts.preview();
				preview?.endFollow();
				preview?.markField?.(active && projection.toProjection(active));
				if (!landing) follow(active, 'now');
			},
			onFocusLeave() {
				active = undefined;
				if (!disposed) opts.preview()?.markField?.(undefined);
			},
			onReviewDrawn(drawn) {
				const key = drawn.open.join('\n');
				if (disposed || key === reviewing) return;
				reviewing = key;
				if (opts.editor()?.projectReview || review !== 'none') void compile();
			}
		},
		preview: {
			onPick(at) {
				if (disposed) return;
				const editor = opts.editor();
				const live = projection.toLive(at);
				if (!editor || !live) return;
				if ('review' in live) void editor.revealReview?.(live.review);
				else void land(editor, live);
			},
			onError(err) {
				if (err.code !== 'paint-failed') return reportError(undefined, err);
				if (disposed || trapped) return;
				if (isBackendTrap(err.cause)) return trap(err.cause);
				if (paintFailed) return;
				paintFailed = true;
				emit();
			}
		},
		wrote,
		flush,
		async render(format) {
			if (disposed) return undefined;
			await flush();
			if (disposed || trapped || !session) return undefined;
			if (review === 'shown') return renderDocument(session, format);
			if (refused.length) return undefined;
			return renderOf(session, format);
		},
		async dispose(unmounted) {
			if (disposed) return;
			disposed = true;
			stop();
			const opened = session;
			session = undefined;
			state = { ...state, session: undefined };
			opts.onState?.(state);
			await unmounted?.();
			freeQuietly(opened);
		}
	};
}

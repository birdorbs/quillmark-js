// The glue every shell over the two surfaces writes, packaged as one opt-in policy over one
// document. Framework-free: the surfaces are reached through getters, and the host renders
// from the state it is handed.
import {
	isQuillmarkError,
	type Artifact,
	type ChangeSet,
	type Diagnostic,
	type Document,
	type Engine,
	type LiveSession,
	type OutputFormat,
	type Quill
} from '@quillmark/wasm';
import type { Landing, Place } from '../core/address.js';
import { errorMessage, reportError, type EditorError } from '../core/errors.js';
import type { ReviewDrawn, ReviewProjection } from '../visual/review.js';
import type { ActiveLeaf, EditorChange } from '../visual/signals.js';
import { backendTrapped, isBackendTrap, latch } from './trap.js';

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
}

export interface WorkspaceOptions {
	/** The engine the session opens on. A promise is awaited by the open, so the editor need not
	 *  wait on it. */
	engine: Engine | Promise<Engine>;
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
	/** The milliseconds a prose or field edit waits for the next before it compiles. Default
	 *  120. */
	debounce?: number;
	/** Called with the new state on every change. Not called at creation: read `state` then. */
	onState?: (state: WorkspaceState) => void;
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

export interface WorkspaceState {
	/** The session this workspace opened, until it is disposed. Mount the preview over it. */
	session: LiveSession | undefined;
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

export interface Workspace {
	readonly state: WorkspaceState;
	/** What the editor mounts over: the options' own handles. */
	readonly quill: Quill;
	readonly doc: Document;
	/** Handlers for `<VisualEditor>`, to spread onto it or call from the host's own. */
	readonly editor: {
		readonly onChange: (change: EditorChange) => void;
		readonly onCaretMove: (at: Place) => void;
		readonly onActiveLeafChange: (active?: ActiveLeaf) => void;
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
	 * A file, once the pending compile has run and the open in flight landed. `of: 'document'`,
	 * the default, is the document in hand, never an unaccepted proposal; `of: 'preview'` is what
	 * the preview shows. `undefined` where that does not compile, which `state` says why, or the
	 * workspace is disposed or trapped. A render the engine refuses throws.
	 */
	render(
		format: OutputFormat,
		opts?: { of?: 'document' | 'preview' }
	): Promise<Artifact | undefined>;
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

function freeQuietly(session: LiveSession | undefined): void {
	try {
		session?.free();
	} catch {
		// A trapped build may refuse the free; the reload reclaims it.
	}
}

const SAME: ReviewProjection = { ids: [], toProjection: (at) => at, toLive: (at) => at };

export function createWorkspace(opts: WorkspaceOptions): Workspace {
	const { quill, doc } = opts;
	const debounce = opts.debounce ?? 120;

	let session: LiveSession | undefined;
	let refused: Diagnostic[] = [];
	let formats: OutputFormat[] = [];
	let paintFailed = false;
	let trapped = backendTrapped();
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

	const warnings = (): Diagnostic[] =>
		(session?.warnings ?? []).flatMap((d) => {
			if (!d.path) return [d];
			const path = projection.toLive(d.path);
			return typeof path === 'string' ? [{ ...d, path }] : [];
		});

	const snapshot = (): WorkspaceState => ({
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
		state = snapshot();
		opts.onState?.(state);
	}

	function stop(): void {
		clearTimeout(timer);
		timer = undefined;
	}

	/** The render build is gone: drop the session for the surfaces to unmount, then free it. */
	function trap(err?: unknown): void {
		if (trapped) return;
		latch();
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

	/** Whether this workspace is trapped, taking up a trap another one in the process latched. */
	function struck(): boolean {
		if (!trapped && backendTrapped()) trap();
		return trapped;
	}

	function open(): Promise<void> {
		behind = false;
		const run = (async () => {
			try {
				const engine = await opts.engine;
				formats = await engine.supportedFormats(quill);
				if (struck()) return;
				const opened = await engine.open(quill, doc);
				if (disposed || struck()) return freeQuietly(opened);
				session = opened;
				refused = [];
			} catch (err) {
				if (disposed) return;
				if (isBackendTrap(err)) return trap(err);
				refused = diagnosticsOf(err);
			} finally {
				opening = undefined;
			}
			if (behind || (reviewing && opts.editor()?.projectReview)) return compile();
			emit();
		})();
		opening = run;
		return run;
	}

	/** Compile the open review into a copy of the document, freed in every path. */
	function project(live: LiveSession): WorkspaceState['review'] | 'trapped' {
		const editor = opts.editor();
		if (!editor?.projectReview) return 'none';
		const copy = doc.clone();
		let change: ChangeSet;
		try {
			const projected = editor.projectReview(copy);
			if (!projected.ids.length) return 'none';
			change = live.update(copy);
			projection = projected;
		} catch (err) {
			if (!isBackendTrap(err)) return 'failed';
			trap(err);
			return 'trapped';
		} finally {
			copy.free();
		}
		review = 'shown';
		refused = [];
		opts.preview()?.refresh(change);
		emit();
		return 'shown';
	}

	function compile(): Promise<void> {
		stop();
		if (disposed || struck()) return Promise.resolve();
		if (!session) {
			if (!opening) return open();
			behind = true;
			return opening;
		}
		const projected = reviewing ? project(session) : 'none';
		if (projected === 'shown' || projected === 'trapped') return Promise.resolve();
		projection = SAME;
		review = projected;
		let change: ChangeSet | undefined;
		try {
			change = session.update(doc);
			refused = [];
		} catch (err) {
			if (isBackendTrap(err)) {
				trap(err);
				return Promise.resolve();
			}
			refused = diagnosticsOf(err);
		}
		if (change) opts.preview()?.refresh(change);
		emit();
		return Promise.resolve();
	}

	function wrote(structural = false): void {
		if (disposed || trapped) return;
		if (paintFailed) {
			paintFailed = false;
			emit();
		}
		if (structural) void compile();
		else {
			clearTimeout(timer);
			timer = setTimeout(() => void compile(), debounce);
		}
	}

	async function flush(): Promise<void> {
		if (timer !== undefined) await compile();
		await opening;
	}

	function renderOf(live: LiveSession, format: OutputFormat): Artifact | undefined {
		let artifact: Artifact | undefined;
		try {
			[artifact] = live.render({ format }).artifacts;
		} catch (err) {
			if (!isBackendTrap(err)) throw err;
			trap(err);
			return undefined;
		}
		if (!artifact) throw new Error(`the ${quill.backendId} backend emitted no ${format}`);
		return artifact;
	}

	/** The session holds the projection: compile the document for the file, then the projection
	 *  again for the preview. A document that does not compile leaves the projection painted. */
	function renderDocument(live: LiveSession, format: OutputFormat): Artifact | undefined {
		try {
			live.update(doc);
		} catch (err) {
			if (isBackendTrap(err)) trap(err);
			else {
				refused = diagnosticsOf(err);
				emit();
			}
			return undefined;
		}
		try {
			return renderOf(live, format);
		} finally {
			void compile();
		}
	}

	if (!trapped) void open();

	return {
		get state() {
			return state;
		},
		quill,
		doc,
		editor: {
			onChange(change) {
				wrote(change.source === 'structure');
			},
			onCaretMove(at) {
				if (disposed) return;
				const shown = projection.toProjection(at);
				if (shown) opts.preview()?.focusPosition(shown);
			},
			onActiveLeafChange() {
				if (!disposed) opts.preview()?.endFollow();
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
				else void editor.setCaret(live);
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
		async render(format, { of = 'document' } = {}) {
			if (disposed) return undefined;
			await flush();
			if (disposed || struck() || !session) return undefined;
			if (of === 'document' && review === 'shown') return renderDocument(session, format);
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
			opened?.free();
		}
	};
}

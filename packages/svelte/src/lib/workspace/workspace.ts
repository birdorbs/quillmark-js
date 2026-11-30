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
import type { ActiveLeaf, EditorChange } from '../visual/signals.js';

/** The editor verb the workspace calls: a mounted `<VisualEditor>` carries it. */
export interface WorkspaceEditor {
	setCaret(at: Landing): unknown;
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
	 *  `recompile()`. */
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
	| 'paint-failed';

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
}

export interface Workspace {
	readonly state: WorkspaceState;
	/** Handlers for `<VisualEditor>`, to spread onto it or call from the host's own. */
	readonly editor: {
		readonly onChange: (change: EditorChange) => void;
		readonly onCaretMove: (at: Place) => void;
		readonly onActiveLeafChange: (active?: ActiveLeaf) => void;
	};
	/** Handlers for `<Preview>`, to spread onto it or call from the host's own. */
	readonly preview: {
		readonly onPick: (at: Landing) => void;
		readonly onError: (err: EditorError) => void;
	};
	/** Compile now, for a write the host made to the document itself. Resolves once the compile,
	 *  or the open it waits on or retries, has landed. */
	recompile(): Promise<void>;
	/**
	 * The document in hand as a file: a pending edit compiles first and an open in flight is
	 * waited on. `undefined` where the document does not compile, which `state` says why, or the
	 * workspace is disposed. A render the engine refuses throws.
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

export function createWorkspace(opts: WorkspaceOptions): Workspace {
	const { quill, doc } = opts;
	const debounce = opts.debounce ?? 120;

	let session: LiveSession | undefined;
	let refused: Diagnostic[] = [];
	let formats: OutputFormat[] = [];
	let paintFailed = false;
	let disposed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let opening: Promise<void> | undefined;
	/** Whether an edit landed after the open in flight read the document. */
	let behind = false;

	const snapshot = (): WorkspaceState => ({
		session,
		status: refused.length
			? 'refused'
			: paintFailed
				? 'paint-failed'
				: session
					? 'ready'
					: 'opening',
		diagnostics: merge([
			refused,
			quill.validate(doc),
			session ? session.warnings : [],
			opts.diagnostics?.() ?? []
		]),
		refused,
		formats
	});

	let state = snapshot();

	function emit(): void {
		state = snapshot();
		opts.onState?.(state);
	}

	function open(): Promise<void> {
		behind = false;
		const run = (async () => {
			try {
				const engine = await opts.engine;
				formats = await engine.supportedFormats(quill);
				const opened = await engine.open(quill, doc);
				if (disposed) return opened.free();
				session = opened;
				refused = [];
			} catch (err) {
				if (disposed) return;
				refused = diagnosticsOf(err);
			} finally {
				opening = undefined;
			}
			if (behind) return compile();
			emit();
		})();
		opening = run;
		return run;
	}

	function compile(): Promise<void> {
		clearTimeout(timer);
		timer = undefined;
		if (disposed) return Promise.resolve();
		if (!session) {
			if (!opening) return open();
			behind = true;
			return opening;
		}
		let change: ChangeSet | undefined;
		try {
			change = session.update(doc);
			refused = [];
		} catch (err) {
			refused = diagnosticsOf(err);
		}
		if (change) opts.preview()?.refresh(change);
		emit();
		return Promise.resolve();
	}

	void open();

	return {
		get state() {
			return state;
		},
		editor: {
			onChange(change) {
				if (disposed) return;
				if (paintFailed) {
					paintFailed = false;
					emit();
				}
				if (change.source === 'structure') void compile();
				else {
					clearTimeout(timer);
					timer = setTimeout(() => void compile(), debounce);
				}
			},
			onCaretMove(at) {
				if (!disposed) opts.preview()?.focusPosition(at);
			},
			onActiveLeafChange() {
				if (!disposed) opts.preview()?.endFollow();
			}
		},
		preview: {
			onPick(at) {
				if (!disposed) void opts.editor()?.setCaret(at);
			},
			onError(err) {
				if (err.code !== 'paint-failed') return reportError(undefined, err);
				if (disposed || paintFailed) return;
				paintFailed = true;
				emit();
			}
		},
		recompile: compile,
		async render(format) {
			if (disposed) return undefined;
			if (timer !== undefined) await compile();
			await opening;
			if (disposed || !session || refused.length) return undefined;
			const [artifact] = session.render({ format }).artifacts;
			if (!artifact) throw new Error(`the ${quill.backendId} backend emitted no ${format}`);
			return artifact;
		},
		async dispose(unmounted) {
			if (disposed) return;
			disposed = true;
			clearTimeout(timer);
			timer = undefined;
			const opened = session;
			session = undefined;
			state = { ...state, session: undefined };
			opts.onState?.(state);
			await unmounted?.();
			opened?.free();
		}
	};
}

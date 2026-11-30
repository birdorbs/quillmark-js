// What lives as long as the app rather than one document: the core, the engine over the host's
// fonts, the quill source, and the sequence of opens, the latest of which holds the current
// workspace. Framework-free, as the workspace is.
import {
	Engine,
	type CoreSurface,
	type Document,
	type FontFace,
	type Quill
} from '@quillmark/wasm';
import { init } from '../core/lifecycle.js';
import { createWorkspace, type Workspace, type WorkspaceOptions } from './workspace.js';

export interface RuntimeOptions {
	/** Where a quill comes from by ref: a `Quiver` from `@quillmark/quiver` is one. Every quill is
	 *  borrowed, and the runtime frees none. */
	quills: { getQuill(ref: string): Promise<Quill> };
	/** The engine's font library, as `loadSuite()` from `@quillmark/fonts` resolves it. Awaited by
	 *  the engine alone, so the editor never waits on it. */
	fonts?: Promise<Uint8Array[]> | Uint8Array[];
	/** Resolves once the host's surfaces have left the page, as Svelte's `tick` does. A replaced
	 *  workspace and its document are freed after it. */
	unmounted?: () => Promise<void>;
	/** Called whenever the current workspace changes, with the new one or `undefined`. */
	onWorkspace?: (ws: Workspace | undefined) => void;
}

/** What an open is handed: the quill, borrowed, and the document, the runtime's from then. */
export interface Loaded {
	quill: Quill;
	doc: Document;
	/** Frees the document in the runtime's stead, where that takes more than `doc.free()`: a
	 *  collaboration session's document leaves its room first. */
	free?: () => void;
}

export interface Runtime {
	/** This package's `init()`: the editor mounts on this alone. */
	readonly core: Promise<CoreSurface>;
	/** The engine over `fonts`, built on first read. Rejects where the fonts do; an open on it is
	 *  then refused. */
	readonly engine: Promise<Engine>;
	/** A quill by ref, borrowed from `quills`. */
	quill(ref: string): Promise<Quill>;
	/** The faces for the editor's `fonts` prop; `[]` where they cannot be read. */
	fontFaces(quill: Quill): Promise<FontFace[]>;
	/** The workspace over the document the latest open landed, or `undefined`. */
	readonly workspace: Workspace | undefined;
	/**
	 * Open the document `load` resolves to, once the core stands, in a workspace that replaces the
	 * current one. The latest call wins: a load that lands after a later `open` or a `close` is
	 * `superseded` and its document freed; one equal to the current document over the same quill
	 * is freed and the current workspace `kept`, so an autosave echo never remounts the editor.
	 * On `opened`, `onWorkspace` hears the new workspace before the previous one is disposed and
	 * its document freed. A load that throws rejects with its error while it is the latest, and
	 * leaves the current workspace standing.
	 *
	 * The document is the runtime's from the moment `load` returns it, freed, through the
	 * loader's `free` where it hands one, when a later open replaces it, on `close` and on
	 * `dispose`. A bare `createWorkspace` borrows its document instead.
	 */
	open(
		load: () => Loaded | Promise<Loaded>,
		opts: Omit<WorkspaceOptions, 'engine' | 'quill' | 'doc'>
	): Promise<'opened' | 'kept' | 'superseded'>;
	/** Dispose the current workspace and free its document, superseding any open in flight. */
	close(): Promise<void>;
	/** Close, and refuse every open after: each is `superseded` without running its load. */
	dispose(): Promise<void>;
}

export function createRuntime(opts: RuntimeOptions): Runtime {
	const core = init();
	core.catch(() => {});
	let engine: Promise<Engine> | undefined;
	let current: { ws: Workspace; loaded: Loaded } | undefined;
	let turn = 0;
	let disposed = false;

	const engineOf = (): Promise<Engine> =>
		(engine ??= core
			.then(() => opts.fonts)
			.then((fonts) => (fonts ? new Engine({ fonts }) : new Engine())));

	const release = (loaded: Loaded): void => (loaded.free ? loaded.free() : loaded.doc.free());

	async function swap(next: typeof current): Promise<void> {
		const previous = current;
		current = next;
		opts.onWorkspace?.(next?.ws);
		if (!previous) return;
		await previous.ws.dispose(opts.unmounted);
		release(previous.loaded);
	}

	return {
		core,
		get engine() {
			return engineOf();
		},
		quill: (ref) => opts.quills.getQuill(ref),
		fontFaces: (quill) =>
			engineOf()
				.then((ready) => ready.fontFaces(quill))
				.catch(() => []),
		get workspace() {
			return current?.ws;
		},
		async open(load, workspace) {
			const mine = ++turn;
			const latest = () => mine === turn && !disposed;
			try {
				await core;
			} catch (err) {
				if (latest()) throw err;
				return 'superseded';
			}
			if (!latest()) return 'superseded';
			let loaded: Loaded;
			try {
				loaded = await load();
			} catch (err) {
				if (latest()) throw err;
				return 'superseded';
			}
			if (!latest()) {
				release(loaded);
				return 'superseded';
			}
			if (current && current.ws.quill === loaded.quill && current.ws.doc.equals(loaded.doc)) {
				release(loaded);
				return 'kept';
			}
			const ws = createWorkspace({
				...workspace,
				engine: engineOf(),
				quill: loaded.quill,
				doc: loaded.doc
			});
			await swap({ ws, loaded });
			return 'opened';
		},
		async close() {
			++turn;
			if (current) await swap(undefined);
		},
		async dispose() {
			disposed = true;
			++turn;
			if (current) await swap(undefined);
		}
	};
}

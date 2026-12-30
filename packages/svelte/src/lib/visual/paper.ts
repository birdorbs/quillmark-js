// What a document's references can name past the leaf they are written in, published to the tree: a
// prose leaf eight components down reads it without a prop at each level.
import { getContext, setContext } from 'svelte';
import type { Around, Bibliography } from '../core/codec/index.js';

const KEY = Symbol('qm-paper');

export interface Paper {
	/** The document card's bibliography; absent where the quill declares none. */
	readonly bibliography: Bibliography | undefined;
	/** The box the references open over, where the host gives one. */
	beside(): HTMLElement | undefined;
	/** The keys the engine reported as naming nothing, of the references in the leaf `key`. */
	unresolved(key: string): ReadonlySet<string> | undefined;
	/** The document past the leaf `key`. */
	around(key: string): Around;
}

export function setPaper(paper: Paper): void {
	setContext(KEY, paper);
}

export function paper(): Paper | undefined {
	return getContext<Paper | undefined>(KEY);
}

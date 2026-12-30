// The fixture quills, and peers: Documents each bound to their own Y.Doc, wired so every update
// one makes lands in the others' inboxes, delivered only when a test says.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Y from 'yjs';
import { init, type Addr, type Document, type Quill, type Step } from '@quillmark/wasm';
import {
	bindDocument,
	seedDocument,
	type DocumentBinding,
	type RemoteChange
} from '../src/document.js';
import { type Delta } from '../src/delta.js';
import { CARDS, KIND, canonical } from '../src/shape.js';

export const core = await init();

const FIXTURES = join(
	dirname(fileURLToPath(import.meta.url)),
	'..',
	'..',
	'..',
	'fixtures',
	'quills'
);
const ROOTS = { showcase: 'showcase/1.0.0', usaf_memo: 'usaf_memo/0.0.0' } as const;
export type FixtureName = keyof typeof ROOTS;

const quills = new Map<FixtureName, Quill>();
export function quill(name: FixtureName = 'showcase'): Quill {
	let held = quills.get(name);
	if (held) return held;
	const root = join(FIXTURES, ROOTS[name]);
	const tree = new Map<string, Uint8Array>();
	const walk = (dir: string): void => {
		for (const entry of readdirSync(dir)) {
			const abs = join(dir, entry);
			if (statSync(abs).isDirectory()) walk(abs);
			else tree.set(relative(root, abs).split(sep).join('/'), new Uint8Array(readFileSync(abs)));
		}
	};
	walk(root);
	held = core.Quill.fromTree(tree);
	quills.set(name, held);
	return held;
}

export interface Peer {
	doc: Document;
	ydoc: Y.Doc;
	binding: DocumentBinding;
	inbox: Uint8Array[];
	changes: RemoteChange[];
	errors: unknown[];
	/** What `onHolding` said, in order. */
	turns: boolean[];
}

/** `n` peers over one starting Document, each joining from the same seed, history kept; the
 *  one at `leader`, if given, leads. */
export function peers(
	n: number,
	start: () => Document,
	q: Quill = quill(),
	leader?: number
): Peer[] {
	const first = start();
	const seed = seedDocument(first, q);
	first.free();
	const all: Peer[] = [];
	for (let i = 0; i < n; i++) {
		const ydoc = new Y.Doc({ gc: false });
		ydoc.clientID = i + 1;
		Y.applyUpdate(ydoc, seed, 'net');
		const doc = start();
		const peer = { doc, ydoc, inbox: [], changes: [], errors: [], turns: [] } as unknown as Peer;
		peer.binding = bindDocument({
			doc,
			quill: q,
			ydoc,
			leader: i === leader,
			onRemote: (c) => peer.changes.push(c),
			onError: (e) => peer.errors.push(e),
			onHolding: (holding) => peer.turns.push(holding)
		});
		ydoc.on('update', (update: Uint8Array, origin: unknown) => {
			if (origin === 'net') return;
			for (const other of all) if (other !== peer) other.inbox.push(update);
		});
		all.push(peer);
	}
	return all;
}

/** A client that writes to its Y.Doc directly, holding no Document and no binding. */
export interface Rogue {
	ydoc: Y.Doc;
	inbox: Uint8Array[];
}

/** A rogue joined to `all`, from their state now; its updates land in their inboxes and theirs
 *  in its own. */
export function rogue(all: Peer[], clientID = all.length + 1): Rogue {
	const ydoc = new Y.Doc({ gc: false });
	ydoc.clientID = clientID;
	Y.applyUpdate(ydoc, Y.encodeStateAsUpdate(all[0].ydoc), 'net');
	const out: Rogue = { ydoc, inbox: [] };
	ydoc.on('update', (update: Uint8Array, origin: unknown) => {
		if (origin === 'net') return;
		for (const p of all) p.inbox.push(update);
	});
	for (const p of all)
		p.ydoc.on('update', (update: Uint8Array, origin: unknown) => {
			if (origin !== 'net') out.inbox.push(update);
		});
	return out;
}

/** Deliver up to `max` of `peer`'s pending updates, in the order `pick` chooses. */
export function deliver(
	peer: Peer | Rogue,
	pick: (n: number) => number = () => 0,
	max = Infinity
): void {
	for (let k = 0; k < max && peer.inbox.length; k++) {
		const [update] = peer.inbox.splice(pick(peer.inbox.length), 1);
		Y.applyUpdate(peer.ydoc, update, 'net');
	}
}

/** Deliver everything, including what delivering makes. */
export function settle(all: (Peer | Rogue)[]): void {
	for (let round = 0; round < 20 && all.some((p) => p.inbox.length); round++)
		for (const p of all) deliver(p);
}

/** The Document as a comparable value: its cards in order, each card's `$id` and fields by name. */
export function snapshot(doc: Document): string {
	const card = (c: ReturnType<Document['card']>) => ({
		id: c.id,
		kind: c.kind,
		title: c.title,
		label: c.label,
		fields: Object.fromEntries(
			c.payloadItems.flatMap((i) => (i.type === 'field' ? [[i.key, i.value]] : []))
		),
		body: c.body
	});
	return canonical({
		document: card(doc.documentCard),
		bibliography: doc.bibliography ?? null,
		cards: doc.cards.map(card)
	});
}

export { canonical };

/** Apply `ops` to the text at `addr` as a typist would, one splice each, its card named by `$id`
 *  as a content write takes it. */
export function edit(doc: Document, addr: Addr, ops: Delta['ops']): void {
	const card = typeof addr.card === 'number' ? doc.card(addr.card).id : addr.card;
	const at = { ...addr, ...(card === undefined ? {} : { card }) };
	let text = doc.read(at).text;
	let pos = 0;
	const steps: Step[] = [];
	for (const op of ops) {
		if ('retain' in op) pos += op.retain;
		else if ('delete' in op) {
			steps.push({ splice: { at: pos, delete: text.slice(pos, pos + op.delete), insert: '' } });
			text = text.slice(0, pos) + text.slice(pos + op.delete);
		} else {
			steps.push({ splice: { at: pos, insert: op.insert } });
			text = text.slice(0, pos) + op.insert + text.slice(pos);
			pos += op.insert.length;
		}
	}
	doc.apply(at, { steps });
}

/** An update over the state `base` adds up to that pushes a card of a kind no Document accepts. */
export function unknownCard(base: Uint8Array[]): Uint8Array {
	const y = new Y.Doc();
	Y.applyUpdate(y, Y.mergeUpdates(base));
	const before = Y.encodeStateVector(y);
	y.transact(() => {
		y.getMap('bogus').set(KIND, 'Not A Kind!');
		y.getArray<string>(CARDS).push(['bogus']);
	});
	return Y.encodeStateAsUpdate(y, before);
}

export function memoryStorage(): Storage {
	const data = new Map<string, string>();
	return {
		get length() {
			return data.size;
		},
		key: (i) => [...data.keys()][i] ?? null,
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => void data.set(k, v),
		removeItem: (k) => void data.delete(k),
		clear: () => data.clear()
	};
}

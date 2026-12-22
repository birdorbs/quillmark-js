// Convergence under random concurrent edits. Three peers edit one Document the way the editor
// commits (`apply` on content, the typed writer on fields, the card verbs on the list), push
// after each, exchange Y updates at random times and in random order, and must end holding one
// Document. The mix leans on where the content model fights a CRDT: items inserted into one list
// (container runs), tables edited and typed around (slots), and cards moved and edited at once.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { Addr, Change, Content, Document, Quill } from '@quillmark/wasm';
import type { CardOp } from '../src/document.js';
import { project } from '../src/project.js';
import { CARDS, MAIN, SLOT, contentRoot, contentTypes, readField } from '../src/shape.js';
import { withoutAnchors } from '../src/write.js';
import {
	core,
	deliver,
	peers,
	quill,
	rogue,
	settle,
	snapshot,
	canonical,
	type Peer,
	type Rogue
} from './helpers.js';

const SEEDS = 120;
const STEPS = 40;

/** A seeded PRNG (mulberry32), so a failing seed replays. */
function rng(seed: number) {
	let t = seed >>> 0;
	const next = () => {
		t = (t + 0x6d2b79f5) >>> 0;
		let r = Math.imul(t ^ (t >>> 15), 1 | t);
		r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
		return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
	};
	const int = (n: number) => Math.floor(next() * n);
	return { next, int, pick: <T>(xs: readonly T[]): T => xs[int(xs.length)] };
}
type Rng = ReturnType<typeof rng>;

const WORDS = ['a', 'bc', 'def', ' ', 'xy z', '🎉', 'é'];
const SLOT = '￼';

/** The UTF-16 offset of USV position `k` of `text`. */
const unit = (text: string, k: number): number => Array.from(text).slice(0, k).join('').length;
/** Each block's id with its USV range, `\n` excluded. */
const blockRanges = (rt: Content) => {
	const chars = Array.from(rt.text);
	let start = 0;
	return rt.blocks.map((b) => {
		let end = start;
		while (end < chars.length && chars[end] !== '\n') end++;
		const range = { block: b, start, end };
		start = end + 1;
		return range;
	});
};
const fresh = (r: Rng) => `f${r.int(2 ** 30).toString(36)}`;

type Write = (doc: Document, at: Addr) => unknown;

/** One random content edit over `rt`: a change, or a structural edit the Document makes at an
 *  address; `undefined` where the pick does not apply. */
function contentEdit(r: Rng, rt: Content): Change | Write | undefined {
	const { importMarkdown } = core;
	const deleteRange =
		(s: number, e: number): Write =>
		(d, a) =>
			d.deleteRange(a, s, e);
	const splitBlock =
		(at: number, id: string): Write =>
		(d, a) =>
			d.splitBlock(a, at, { id });
	const len = Array.from(rt.text).length;
	const u = (k: number) => unit(rt.text, k);
	const ranges = blockRanges(rt);
	const { block, start, end } = r.pick(ranges);
	const slots = Array.from(rt.text).flatMap((c, i) => (c === SLOT ? [i] : []));
	switch (
		r.pick([
			'type',
			'type',
			'type',
			'delete',
			'enter',
			'item',
			'item',
			'list',
			'quote',
			'nest',
			'heading',
			'bold',
			'table',
			'cell',
			'cell',
			'nearTable',
			'nearTable',
			'cut'
		] as const)
	) {
		case 'type':
			return { steps: [{ splice: { at: u(r.int(len + 1)), insert: r.pick(WORDS) } }] };
		case 'delete': {
			if (!len) return undefined;
			const at = r.int(len);
			return deleteRange(u(at), u(at + 1 + r.int(Math.min(4, len - at))));
		}
		case 'enter':
			return splitBlock(u(r.int(len + 1)), fresh(r));
		case 'item': {
			// Enter at the end of a block inside a list.
			const listed = ranges.filter((x) => x.block.path?.length);
			if (!listed.length) return undefined;
			return splitBlock(u(r.pick(listed).end), fresh(r));
		}
		case 'list':
			return (d, a) => d.wrap(a, block.id, block.id, { kind: 'list', ordered: r.next() < 0.5 });
		case 'quote':
			return block.path?.length
				? (d, a) => d.outdent(a, block.id, block.id)
				: (d, a) => d.wrap(a, block.id, block.id, { kind: 'quote' });
		case 'nest':
			return (d, a) => d.indent(a, block.id, block.id);
		case 'heading':
			return {
				steps: [{ setBlock: { id: block.id, kind: 'heading', attrs: { level: 1 + r.int(3) } } }]
			};
		case 'bold': {
			if (end <= start) return undefined;
			const a = start + r.int(end - start);
			const b = a + 1 + r.int(end - a);
			return { steps: [{ mark: { start: u(a), end: u(b), add: r.next() < 0.7, type: 'strong' } }] };
		}
		case 'table': {
			const island = {
				...importMarkdown('| t |\n| - |').content.islands![0],
				id: `isl-${r.int(3)}`
			};
			return {
				steps: [
					{
						splice: {
							at: u(end),
							insert: `\n${SLOT}`,
							blocks: [{ id: fresh(r), kind: 'para' }],
							islands: [island]
						}
					}
				]
			};
		}
		case 'cell': {
			const island = rt.islands?.length ? r.pick(rt.islands) : undefined;
			if (island?.type !== 'table' || !island.slots) return undefined;
			const slot = r.pick(Object.keys(island.slots));
			return {
				steps: [
					{
						nested: {
							island: island.id,
							slot,
							change: { steps: [{ splice: { at: 0, insert: r.pick(WORDS) } }] }
						}
					}
				]
			};
		}
		case 'nearTable': {
			if (!slots.length) return undefined;
			const s = r.pick(slots);
			const at = r.next() < 0.5 ? Math.max(0, s - 1) : Math.min(len, s + 2);
			return { steps: [{ splice: { at: u(at), insert: r.pick(WORDS) } }] };
		}
		case 'cut': {
			// A deletion that spans a table's slot, the edit that deletes an island.
			if (!slots.length) return undefined;
			const s = r.pick(slots);
			const at = Math.max(0, s - r.int(3));
			return deleteRange(u(at), u(Math.min(len, s + 1 + r.int(2))));
		}
	}
}

/** Every content field a peer's Document holds: bodies, and the declared `richtext` fields. */
/** The content fields `p`'s cards declare, where a random edit lands. */
function contentAddrs(q: Quill, p: Peer): Addr[] {
	const out: Addr[] = [{}];
	for (const [name, f] of Object.entries(q.schema.main.fields))
		if (f.type === 'richtext') out.push({ field: name });
	p.doc.cards.forEach((c, i) => {
		out.push({ card: i });
		for (const [name, f] of Object.entries(q.schema[c.kind]?.fields ?? {}))
			if (f.type === 'richtext') out.push({ card: i, field: name });
	});
	return out;
}

/** Every content root Y holds for `p`: each card's body, and each field its map marks `@f`
 *  as content, whatever the card's kind declares. */
function contentRoots(p: Peer): { addr: Addr; card: string; root: string }[] {
	const names = ['main', ...p.binding.ids];
	return names.flatMap((card, k) => {
		const at: Addr = k ? { card: k - 1 } : {};
		const out = [{ addr: at, card, root: contentRoot(card) }];
		for (const [key, form] of p.ydoc.getMap<unknown>(card).entries())
			if (key.startsWith('@') && form === 'content' && !BAD_KEY.includes(key))
				out.push({
					addr: { ...at, field: key.slice(1) },
					card,
					root: contentRoot(card, key.slice(1))
				});
		return out;
	});
}

/** One random local edit on `p`, pushed; whether anything landed. */
function edit(r: Rng, q: Quill, p: Peer): boolean {
	const doc = p.doc;
	const kinds = Object.keys(q.schema).filter((k) => k !== 'main');
	let op: CardOp | undefined;
	try {
		switch (
			r.pick([
				'content',
				'content',
				'content',
				'content',
				'content',
				'text',
				'value',
				'value',
				'clear',
				'insert',
				'remove',
				'move',
				'move',
				'retype',
				'rename'
			] as const)
		) {
			case 'content': {
				const addr = r.pick(contentAddrs(q, p));
				if (doc.getStored(addr) == null) return false;
				const at = typeof addr.card === 'number' ? { ...addr, card: doc.card(addr.card).id } : addr;
				const change = contentEdit(r, doc.read(at));
				if (!change) return false;
				if (typeof change === 'function') change(doc, at);
				else doc.apply(at, change);
				break;
			}
			case 'text':
				q.writer(doc).set('subtitle', `${r.pick(WORDS)}${r.pick(WORDS)}`);
				break;
			case 'value': {
				const w = q.writer(doc);
				if (r.next() < 0.5) w.set('columns', 1 + r.int(3));
				else
					w.set(
						'keywords',
						[r.pick(WORDS), r.pick(WORDS)].map((s) => s.trim() || 'k')
					);
				break;
			}
			case 'clear':
				doc.removeField(r.pick(['columns', 'keywords', 'subtitle', 'abstract']));
				break;
			case 'insert': {
				const kind = r.pick(kinds);
				const card = q.seedCard(kind, doc.seedOverlay(kind));
				if (!card) return false;
				const at = r.int(doc.cardCount + 1);
				doc.unchecked.insertCard(card, at);
				op = { op: 'insert', at };
				break;
			}
			case 'remove': {
				if (!doc.cardCount) return false;
				const at = r.int(doc.cardCount);
				doc.removeCard(at);
				op = { op: 'remove', at };
				break;
			}
			case 'move': {
				if (doc.cardCount < 2) return false;
				const from = r.int(doc.cardCount);
				const to = Math.min(doc.cardCount - 1, Math.max(0, from + (r.next() < 0.5 ? -1 : 1)));
				if (from === to) return false;
				doc.moveCard(from, to);
				op = { op: 'move', from, to };
				break;
			}
			case 'retype': {
				if (!doc.cardCount) return false;
				const at = r.int(doc.cardCount);
				const was = doc.card(at);
				doc.removeCard(at);
				try {
					doc.unchecked.insertCard({ ...was, kind: r.pick(kinds) }, at);
				} catch (e) {
					doc.unchecked.insertCard(was, at);
					throw e;
				}
				break;
			}
			case 'rename': {
				if (!doc.cardCount) return false;
				doc.storeExt({ card: r.int(doc.cardCount) }, { editor: { title: r.pick(WORDS) } });
				break;
			}
		}
	} catch {
		return false;
	}
	p.binding.push(op);
	return true;
}

/** Values no writer produces for a block's path or kind: not JSON, or JSON of another shape. */
const BAD_PATH = ['{', 'nope', '', '"x"', '{"a":1}', '[1,{}]', 'null', '42'];
const BAD_KIND = [
	'{',
	'nope',
	'',
	'[]',
	'null',
	'42',
	'"para"',
	'{"kind":"nope"}',
	'{"attrs":{}}',
	'{"kind":"heading","attrs":{"level":"x"}}'
];

/** Writes no binding makes that the projection reads past: attributes the text does not fit. */
const MISPLACED = ['onText', 'onLine', 'onSlot'] as const;
/** Writes no binding makes that the projection reads as defaults: records that do not parse or
 *  have the wrong shape, and block ids that are not strings or that another block holds. */
const MALFORMED = ['path', 'kind', 'meta', 'id', 'island', 'slot', 'container', 'mark'] as const;
/** Writes no binding makes that hold no record at all where one stands: an embed that is no map, a
 *  shared type or a value JSON has no form of inside a record, and a name that is another root's. */
const SHAPELESS = ['embed', 'foreign', 'type', 'cards', 'key', 'value'] as const;
/** Entries of `$cards` that name no card, two of them roots of another shape. */
const BAD_CARD = [7, null, { a: 1 }, '', CARDS, MAIN, `${MAIN}/$body`, 'nobody'];
/** Keys of a card's map that name no field, though each is a content root's name. */
const BAD_KEY = ['@$body', '@$body#block0', '@$body#containers', '@', '@@x', '/'];
type Hostile = (typeof MISPLACED)[number] | (typeof MALFORMED)[number] | (typeof SHAPELESS)[number];

/** The main card and each composable card `ydoc` lists. */
function cardsOf(ydoc: Y.Doc): string[] {
	const listed = ydoc.getArray<unknown>(CARDS).toArray();
	return [
		MAIN,
		...listed.filter(
			(c): c is string => typeof c === 'string' && !BAD_CARD.includes(c) && ydoc.getMap(c).size > 0
		)
	];
}

/** Every content root `ydoc` holds: each card's body, and each field its map marks content. */
function rootsOf(ydoc: Y.Doc): string[] {
	return cardsOf(ydoc).flatMap((card) => [
		contentRoot(card),
		...[...ydoc.getMap<unknown>(card).entries()].flatMap(([key, form]) =>
			key.startsWith('@') && form === 'content' && !BAD_KEY.includes(key)
				? [contentRoot(card, key.slice(1))]
				: []
		)
	]);
}

/** One write of a kind in `kinds` to a random content root of `ydoc`, as a client that skips
 *  the binding can make. */
function hostile(r: Rng, ydoc: Y.Doc, kinds: readonly Hostile[]): void {
	const root = r.pick(rootsOf(ydoc));
	const { text, meta, containers } = contentTypes(ydoc, root);
	const lines: number[] = [];
	const chars: number[] = [];
	const embeds: { at: number; map: Y.Map<unknown> }[] = [];
	let at = 0;
	for (const op of text.toDelta() as { insert: string | object }[]) {
		if (typeof op.insert === 'string') {
			for (let k = 0; k < op.insert.length; k++)
				(op.insert[k] === '\n' ? lines : chars).push(at + k);
			at += op.insert.length;
		} else if (op.insert instanceof Y.Map) embeds.push({ at: at++, map: op.insert });
		else at++;
	}
	/** Set `attrs` on a random block's record: a `\n`, or block 0's map. */
	const record = (attrs: Record<string, unknown>) => {
		if (lines.length && r.next() < 0.7) text.format(r.pick(lines), 1, attrs);
		else for (const [k, v] of Object.entries(attrs)) meta.set(k, v);
	};
	ydoc.transact(() => {
		switch (r.pick(kinds)) {
			case 'onText':
				// Line keys on a character that opens no block.
				if (chars.length)
					text.format(r.pick(chars), 1, { 'qm:id': 'rogue', 'qm:kind': '{"kind":"para"}' });
				return;
			case 'onLine':
				// Marks on a `\n`, one of them of the wrong type.
				if (lines.length) text.format(r.pick(lines), 1, { strong: true, link: 42 });
				return;
			case 'onSlot':
				if (embeds.length)
					text.format(r.pick(embeds).at, 1, { 'qm:id': 'rogue', 'qm:path': r.pick(BAD_PATH) });
				return;
			case 'path':
				return record({ 'qm:path': r.pick(BAD_PATH) });
			case 'kind':
				return record({ 'qm:kind': r.pick(BAD_KIND) });
			case 'meta':
				// A key block 0's map holds beside its record.
				return meta.set('qm:codec', r.pick(['plain', 'nope', 7]));
			case 'id':
				// A block id that is not a string, or one another block holds.
				return record({ 'qm:id': r.next() < 0.5 ? 42 : (meta.get('qm:id') ?? 'dup') });
			case 'island': {
				const map = new Y.Map<unknown>();
				if (r.next() < 0.5) map.set('id', `rogue-${r.int(3)}`);
				else map.set('type', r.pick(['table', 'nope']));
				if (r.next() < 0.5) map.set('props', r.pick([null, 'x', { columns: 'x' }]));
				return text.insertEmbed(r.int(text.length + 1), map);
			}
			case 'slot': {
				if (!embeds.length) return;
				const { map } = r.pick(embeds);
				const slot = r.pick([...map.keys()].filter((k) => k.startsWith('slot:'))) ?? 'slot:x';
				return map.set(slot, r.pick(['nope', null, { text: 5 }, { text: 'a', blocks: 'b' }]));
			}
			case 'mark':
				// A link or font that is not a string.
				if (chars.length)
					text.format(r.pick(chars), 1, r.pick([{ link: 42 }, { font_family: {} }]));
				return;
			case 'embed': {
				const where = r.int(text.length + 1);
				if (r.next() < 0.3) return text.insert(where, SLOT);
				return text.insertEmbed(where, r.pick([{ id: 'isl-0' }, new Y.Text(), new Y.Array()]));
			}
			case 'foreign': {
				// Values among the characters, as a client that reads the root as an array leaves them.
				const as = new Y.Doc({ gc: false });
				as.clientID = 1000 + r.int(1e6);
				Y.applyUpdate(as, Y.encodeStateAsUpdate(ydoc));
				const array = as.getArray(root);
				array.insert(r.int(array.length + 1), [1, true]);
				Y.applyUpdate(ydoc, Y.encodeStateAsUpdate(as, Y.encodeStateVector(ydoc)));
				return as.destroy();
			}
			case 'type': {
				const value = r.pick([new Y.Map([['kind', 'quote']]), new Y.Text('x'), 10n]);
				if (!embeds.length) return containers.set(r.pick(['c0', 'rogue']), value);
				const { map } = r.pick(embeds);
				return map.set(r.pick([...map.keys(), 'props']), value);
			}
			case 'cards': {
				const order = ydoc.getArray<unknown>(CARDS);
				return order.insert(r.int(order.length + 1), [r.pick(BAD_CARD)]);
			}
			case 'key':
				return ydoc.getMap(r.pick(cardsOf(ydoc))).set(r.pick(BAD_KEY), r.pick(['content', 1]));
			case 'value': {
				const map = ydoc.getMap<unknown>(r.pick(cardsOf(ydoc)));
				const keys = [...map.keys()].filter((k) => /^[a-z]/.test(k));
				return map.set(
					r.pick([...keys, 'extra']),
					r.pick([new Y.Map([['a', 1]]), 10n, new Y.Text()])
				);
			}
			case 'container':
				return containers.set(r.pick(['c0', 'rogue']), r.pick(['nope', 7, { kind: 'nope' }]));
		}
	});
}

const HOSTILE_RATE = 0.15;

/** Three peers editing as `edit` does; with `kinds`, a rogue beside them that, at random steps,
 *  writes one of them or takes its pending updates. */
function run(seed: number, q: Quill, kinds?: readonly Hostile[]): { all: Peer[]; edits: number } {
	const r = rng(seed);
	const all = peers(3, () => q.exampleDocument()!, q);
	const bad: Rogue | undefined = kinds && rogue(all);
	let edits = 0;
	for (let step = 0; step < STEPS; step++) {
		if (bad && r.next() < HOSTILE_RATE) {
			if (r.next() < 0.5) hostile(r, bad.ydoc, kinds!);
			else deliver(bad, (n) => r.int(n), 1 + r.int(4));
			continue;
		}
		const p = r.pick(all);
		if (r.next() < 0.6) edits += edit(r, q, p) ? 1 : 0;
		else deliver(p, (n) => r.int(n), 1 + r.int(4));
	}
	settle(bad ? [...all, bad] : all);
	return { all, edits };
}

/** Every way `all` fails to hold one Document whose content roots project to its values. */
function divergences(seed: number, all: Peer[]): string[] {
	const failures: string[] = [];
	const want = snapshot(all[0].doc);
	for (const p of all) {
		if (snapshot(p.doc) !== want) failures.push(`seed ${seed}: documents differ`);
		if (p.errors.length) failures.push(`seed ${seed}: ${String(p.errors[0])}`);
		if (p.binding.holding) failures.push(`seed ${seed}: a field is held`);
		if (p.inbox.length) failures.push(`seed ${seed}: updates never settle`);
		contentRoots(p).forEach(({ addr, card, root }) => {
			const stored = p.doc.getStored(addr);
			const field = addr.field ?? '$body';
			if (typeof stored !== 'object' || stored === null)
				return failures.push(`seed ${seed}: ${card}/${field} holds no content`);
			const projected = project(readField(contentTypes(p.ydoc, root))).content;
			if (canonical(withoutAnchors(stored as Content)) !== canonical(projected))
				failures.push(`seed ${seed}: ${card}/${field} differs from its root`);
			if (canonical(core.normalize(projected)) !== canonical(projected))
				failures.push(`seed ${seed}: ${card}/${field} projection is not canonical`);
		});
	}
	return failures;
}

describe('three peers, random concurrent edits', () => {
	it(`converge over ${SEEDS} seeds`, () => {
		const q = quill();
		const failures: string[] = [];
		let edits = 0;
		for (let seed = 1; seed <= SEEDS; seed++) {
			const out = run(seed, q);
			edits += out.edits;
			failures.push(...divergences(seed, out.all));
		}
		console.log(`fuzz: ${SEEDS} seeds, ${edits} edits landed`);
		expect(failures.slice(0, 10)).toEqual([]);
	});
});

describe('three peers beside a peer that writes what no binding writes', () => {
	it(`converge past attributes the text does not fit, over ${SEEDS} seeds`, () => {
		const q = quill();
		const failures: string[] = [];
		for (let seed = 1; seed <= SEEDS; seed++)
			failures.push(...divergences(seed, run(seed, q, MISPLACED).all));
		expect(failures.slice(0, 10)).toEqual([]);
	});

	// INVARIANTS §"A record is read whole or as its default".
	it(`converge past malformed records, read as their defaults, over ${SEEDS} seeds`, () => {
		const q = quill();
		const failures: string[] = [];
		let edits = 0;
		for (let seed = 1; seed <= SEEDS; seed++) {
			const out = run(seed, q, MALFORMED);
			edits += out.edits;
			failures.push(...divergences(seed, out.all));
		}
		console.log(`fuzz beside a malformed peer: ${SEEDS} seeds, ${edits} edits landed`);
		expect(edits).toBeGreaterThan(0);
		expect(failures.slice(0, 10)).toEqual([]);
	});

	it(`converge past what stands where a record or a name should, over ${SEEDS} seeds`, () => {
		const q = quill();
		const failures: string[] = [];
		for (let seed = 1; seed <= SEEDS; seed++)
			failures.push(...divergences(seed, run(seed, q, SHAPELESS).all));
		expect(failures.slice(0, 10)).toEqual([]);
	});
});

// The document's history on its own, over a real document: what undo takes back and redo makes
// again, alone and beside another writer.
import { describe, expect, it } from 'vitest';
import type { Addr, Change, Content, Document } from '@quillmark/wasm';
import type { Delta } from '$lib/core/codec/positions.js';
import { BODY, createHistory, DOCUMENT, type Held } from '$lib/visual/history.js';
import { sameToReader } from '$lib/visual/merge.js';
import { placeCardInto } from '$lib/visual/structure.js';
import { core, cut, example } from '../helpers/fixtures.js';

const q = cut(['title', 'subtitle', 'errata'], ['section', 'note']);
const md = (text: string): Content => core.importMarkdown(text).content;

/** An editor without its page: edits go in through it, and `theirs` are another writer's. */
function open(body = 'One.\n\nTwo.', clock = { at: 0 }) {
	const doc = example(q);
	doc.replace({}, md(body));
	let keys = Array.from({ length: doc.cardCount }, (_, i) => `k${i}`);
	let next = keys.length;
	const put = (key: string, at: number) => (keys = [...keys.slice(0, at), key, ...keys.slice(at)]);
	const held: Held = {
		doc,
		order: () => keys,
		stored: (addr) => doc.getStored(addr),
		store(addr, value) {
			if (value === undefined) doc.removeField(addr);
			else if (addr.field === undefined || typeof (value as Content)?.text === 'string')
				doc.replace(addr, value as Content);
			else doc.unchecked.storeField(addr, value);
		},
		insert(key, card, at) {
			placeCardInto(doc, card, at);
			put(key, at);
		},
		remove(key) {
			doc.removeCard(keys.indexOf(key));
			keys = keys.filter((k) => k !== key);
		},
		move(key, at) {
			doc.moveCard(keys.indexOf(key), at);
			keys = keys.filter((k) => k !== key);
			put(key, at);
		},
		retype(key, kind) {
			const at = keys.indexOf(key);
			const card = doc.card(at);
			doc.removeCard(at);
			doc.unchecked.insertCard({ ...card, kind }, at);
		},
		label: (key, label) => doc.setCardLabel(keys.indexOf(key), label ?? null)
	};
	const errors: unknown[] = [];
	const history = createHistory(held, {
		now: () => clock.at,
		refused: (e) => errors.push(e)
	});
	const addrOf = (card: string, name: string): Addr => ({
		...(card !== DOCUMENT && { card: doc.cardId(keys.indexOf(card)) }),
		...(name !== BODY && { field: name })
	});
	const me = {
		change(change: Change, card = DOCUMENT, name = BODY, typing = false) {
			const addr = addrOf(card, name);
			const before = doc.getStored(addr) as Content;
			const receipt = doc.apply(addr, change);
			history.wrote(
				card,
				name,
				{ receipt, before, value: doc.getStored(addr) as Content },
				{ typing }
			);
		},
		type(at: number, insert: string) {
			me.change({ steps: [{ splice: { at, insert } }] }, DOCUMENT, BODY, true);
		},
		set(name: string, value: unknown, card = DOCUMENT) {
			const addr = addrOf(card, name);
			const was = doc.getStored(addr);
			held.store(addr, value);
			history.set(card, name, was);
		},
		add(kind: string, at: number) {
			const key = `k${next++}`;
			held.insert(key, q.seedCard(kind, undefined)!, at);
			history.inserted(key);
			return key;
		},
		remove(key: string) {
			const [card, order] = [doc.card(keys.indexOf(key)), keys];
			held.remove(key);
			history.removed(key, card, order);
		},
		move(key: string, at: number) {
			const order = keys;
			held.move(key, at);
			history.moved(key, order);
		},
		retype(key: string, kind: string) {
			const was = doc.card(keys.indexOf(key)).kind;
			held.retype(key, kind);
			history.retyped(key, was);
		}
	};
	const them = {
		type(at: number, insert: string, card = DOCUMENT) {
			doc.apply(addrOf(card, BODY), { steps: [{ splice: { at, insert } }] });
			const delta: Delta = { ops: [...(at ? [{ retain: at }] : []), { insert }] };
			history.heard(card, BODY, delta);
		},
		change(change: Change) {
			doc.apply({}, change);
			history.heard(DOCUMENT, BODY);
		}
	};
	return { doc, history, me, them, errors, keys: () => keys, clock };
}

const text = (doc: Document): string => (doc.getStored({}) as Content).text;
const textOf = (doc: Document, card: number): string => doc.card(card).body.text;
const reads = (doc: Document): unknown[] => [
	doc.documentCard,
	...Array.from({ length: doc.cardCount }, (_, i) => doc.card(i))
];
/** Whether two documents are one to a reader, the ids a write mints aside. */
const alike = (a: unknown, b: unknown): boolean => {
	const values = (cards: unknown) =>
		(cards as { body: Content; title?: Content; kind: string; payloadItems: unknown }[]).map(
			({ body, title, kind, payloadItems }) => ({ body, title, kind, payloadItems })
		);
	const [x, y] = [values(a), values(b)];
	return (
		x.length === y.length &&
		x.every(
			(card, i) =>
				card.kind === y[i]!.kind &&
				sameToReader(card.body, y[i]!.body) &&
				sameToReader(card.title, y[i]!.title) &&
				JSON.stringify(card.payloadItems) === JSON.stringify(y[i]!.payloadItems)
		)
	);
};

const SEEDS = 25;
/** A repeatable run of numbers. */
function dice(seed: number): (n: number) => number {
	return (n) => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return (seed >> 8) % n;
	};
}
const SOURCE = 'alpha beta\n\n- one\n- two\n  - deep\n- three\n\nomega **bold** end\n\n1. x\n2. y';
/** An edit of any kind to `content`. */
function anyChange(content: Content, roll: (n: number) => number, word: string): Change {
	const { blocks } = content;
	const i = roll(blocks.length);
	const block = blocks[i]!;
	const lines = content.text.split('\n');
	const start = lines.slice(0, i).join('\n').length + (i ? 1 : 0);
	const end = start + lines[i]!.length;
	const at = start + roll(end - start + 1);
	const fresh = (n: number) => `${word.replace(/\W/g, '')}${n}`;
	switch (roll(7)) {
		case 0:
		case 1:
			return { steps: [{ splice: { at, insert: word } }] };
		case 2:
			return {
				steps: [{ splice: { at, insert: '\n', blocks: [{ ...block, id: fresh(1) }] } }]
			};
		case 3:
			return end > start
				? { steps: [{ mark: { start, end, add: true, type: 'strong' } }] }
				: { steps: [{ splice: { at, insert: word } }] };
		case 4:
			return { steps: [{ setBlock: { id: block.id, path: [] } }] };
		case 5:
			return { steps: [{ setBlock: { id: block.id, kind: 'heading', attrs: { level: 2 } } }] };
		default: {
			const gone = content.text.slice(at, Math.min(end, at + 1 + roll(6)));
			return gone
				? { steps: [{ splice: { at, delete: gone, insert: '' } }] }
				: { steps: [{ splice: { at, insert: word } }] };
		}
	}
}

describe('alone', () => {
	it('takes any run of edits back to where it began, and makes it again', () => {
		for (let seed = 1; seed <= SEEDS; seed++) {
			const roll = dice(seed);
			const { doc, history, me, keys, errors } = open(SOURCE);
			const began = reads(doc);
			for (let n = 0; n < 14; n++) {
				const key = keys()[roll(keys().length)];
				const what = roll(9);
				try {
					if (what === 0) me.add(roll(2) ? 'note' : 'section', roll(keys().length + 1));
					else if (what === 1 && key) me.remove(key);
					else if (what === 2 && key) me.move(key, roll(keys().length));
					else if (what === 3 && key) me.retype(key, roll(2) ? 'note' : 'section');
					else if (what === 4) me.set('errata', roll(3) ? [`${n}`, 'b'] : undefined);
					else if (what === 5 && key) {
						const at = keys().indexOf(key);
						me.change(anyChange(doc.card(at).body, roll, `(${n})`), key);
					} else me.change(anyChange(doc.documentCard.body, roll, `(${n})`));
				} catch {
					// The document refuses some, which are no edits.
				}
			}
			const ended = reads(doc);
			while (history.can(false)) expect(history.travel(false), `seed ${seed}`).toBeDefined();
			expect(alike(reads(doc), began), `undo, seed ${seed}`).toBe(true);
			while (history.can(true)) expect(history.travel(true), `seed ${seed}`).toBeDefined();
			expect(alike(reads(doc), ended), `redo, seed ${seed}`).toBe(true);
			expect(errors).toEqual([]);
		}
	});
});

describe('beside another writer', () => {
	it('takes back its own words and none of theirs', () => {
		for (let seed = 1; seed <= SEEDS; seed++) {
			const roll = dice(seed);
			const { doc, history, me, them } = open(SOURCE);
			let said = 0;
			const theirs = () => them.type(roll(text(doc).length + 1), `<${said++ % 10}>`);
			for (let n = 0; n < 10; n++) {
				try {
					me.change(anyChange(doc.documentCard.body, roll, '(z)'));
				} catch {
					// Refused, and so no edit.
				}
				if (roll(2)) theirs();
			}
			theirs();
			const ended = doc.documentCard.body;
			while (history.travel(false));
			const left = text(doc);
			expect(left, `seed ${seed}`).not.toMatch(/[()z]/);
			for (const mark of ['<', '>']) expect(left.split(mark)).toHaveLength(said + 1);
			while (history.travel(true));
			expect(sameToReader(doc.documentCard.body, ended), `redo, seed ${seed}`).toBe(true);
		}
	});

	it('makes every step it takes back again, whatever they do', () => {
		for (let seed = 1; seed <= SEEDS; seed++) {
			const roll = dice(seed + 500);
			const { doc, history, me, them } = open(SOURCE);
			for (let n = 0; n < 10; n++) {
				for (const who of roll(2) ? [me, them] : [me])
					try {
						who.change(anyChange(doc.documentCard.body, roll, who === me ? '(z)' : '<w>'));
					} catch {
						// Refused, and so no edit.
					}
			}
			const ended = doc.documentCard.body;
			while (history.travel(false));
			while (history.travel(true));
			expect(sameToReader(doc.documentCard.body, ended), `seed ${seed}`).toBe(true);
		}
	});

	it('finds a write nobody reported, and keeps it', () => {
		const { doc, history, me } = open('One.\n\nTwo.');
		me.type(8, ' mine');
		doc.apply({}, { steps: [{ splice: { at: 0, insert: 'Theirs. ' } }] });
		history.travel(false);
		expect(text(doc)).toBe('Theirs. One.\nTwo.');
		history.travel(true);
		expect(text(doc)).toBe('Theirs. One.\nTwo mine.');

		me.type(0, 'A');
		doc.apply({}, { steps: [{ splice: { at: 0, insert: 'Unheard ' } }] });
		me.type(0, 'B');
		while (history.travel(false));
		expect(text(doc)).toBe('Unheard Theirs. One.\nTwo.');
	});

	it('leaves a block they have changed as they left it', () => {
		const { doc, history, me, them } = open('One.\n\nTwo.');
		const { id } = doc.documentCard.body.blocks[0]!;
		me.change({ steps: [{ setBlock: { id, kind: 'heading', attrs: { level: 2 } } }] });
		them.change({ steps: [{ setBlock: { id, kind: 'heading', attrs: { level: 1 } } }] });
		expect(history.can(false)).toBe(false);
		expect(history.travel(false)).toBeUndefined();
		expect(doc.toMarkdown({})).toMatch(/^# One/);
	});

	it('keeps what they typed in the same cell of a table', () => {
		const { doc, history, me, them } = open('| a | b |\n|---|---|\n| 1 | 2 |');
		const island = doc.documentCard.body.islands![0]!;
		const cell = (insert: string): Change => ({
			steps: [
				{
					nested: {
						island: island.id,
						slot: 's0',
						change: { steps: [{ splice: { at: 0, insert } }] }
					}
				}
			]
		});
		me.change(cell('mine '));
		them.change(cell('theirs '));
		history.travel(false);
		expect(doc.toMarkdown({})).toContain('| theirs a');
	});

	it('takes back a new card only while it is as it was made', () => {
		const { doc, history, me, them, keys } = open();
		const count = keys().length;
		me.type(0, 'A');
		const key = me.add('note', 0);
		them.type(0, 'theirs', key);
		history.travel(false);
		expect(keys()).toHaveLength(count + 1);
		expect(text(doc)).toBe('One.\nTwo.');
	});

	it('makes a step whole or not at all', () => {
		const { doc, history, me, keys } = open();
		const key = keys()[0]!;
		const was = text(doc);
		history.group(() => {
			me.set('errata', ['mine']);
			me.type(0, 'Moved ');
			me.remove(key);
		});
		doc.unchecked.storeField('errata', ['theirs']);
		expect(history.travel(false)).toBeUndefined();
		expect(text(doc)).toBe(`Moved ${was}`);
		expect(keys()).not.toContain(key);
		expect(doc.getStored('errata')).toEqual(['theirs']);
	});
});

describe('a step', () => {
	it('is a run of typing in one place, until a pause', () => {
		const { doc, history, me, clock } = open('One.\n\nTwo.');
		me.type(4, 'a');
		clock.at += 100;
		me.type(5, 'b');
		clock.at += 600;
		me.type(6, 'c');
		clock.at += 100;
		me.type(0, 'd');
		const back = () => (history.travel(false), text(doc));
		expect([back(), back(), back()]).toEqual(['One.abc\nTwo.', 'One.ab\nTwo.', 'One.\nTwo.']);
	});

	it('takes the first words of a field back to none', () => {
		const { doc, history, me } = open();
		doc.removeField('errata');
		me.set('errata', ['a']);
		history.travel(false);
		expect(doc.getStored('errata')).toBeUndefined();
	});

	it('finds the edits made in a card it puts back', () => {
		const { doc, history, me, keys } = open();
		const key = keys()[0]!;
		const was = textOf(doc, 0);
		me.change({ steps: [{ splice: { at: 0, insert: 'Mine ' } }] }, key);
		me.remove(key);
		history.travel(false);
		history.travel(false);
		expect(textOf(doc, 0)).toBe(was);
		expect(keys()[0]).toBe(key);
	});

	it('keeps the last thousand', () => {
		const { history, me, clock } = open();
		for (let n = 0; n < 1010; n++) {
			clock.at += 1000;
			me.type(0, 'x');
		}
		let steps = 0;
		while (history.travel(false)) steps++;
		expect(steps).toBe(1000);
	});
});

// The binding's cases one at a time: the edits where the content model fights a CRDT, and what a
// host hears back through `onRemote`.
import { describe, expect, it } from 'vitest';
import type { Content, ContentContainer, Document } from '@quillmark/wasm';
import * as Y from 'yjs';
import { bindDocument, Diverged, seedDocument } from '../src/document.js';
import { inserts, project } from '../src/project.js';
import { contentRoot, contentTypes, readField } from '../src/shape.js';
import { core, deliver, edit, peers, quill, settle, snapshot, type Peer } from './helpers.js';

const example = () => quill().exampleDocument()!;
const body = (p: Peer, card?: number): Content =>
	p.doc.getStored(card === undefined ? {} : { card }) as Content;
const withBody = (text: string) => (): Document => {
	const doc = example();
	doc.replace(
		{},
		{ text, blocks: text.split('\n').map((_, i) => ({ id: `b${i}`, kind: 'para' as const })) }
	);
	return doc;
};
const LIST: ContentContainer = { id: 'l', kind: 'list', attrs: { ordered: true, start: 1 } };
const listDoc = (): Document => {
	const doc = example();
	doc.replace(
		{},
		{
			text: 'one\ntwo',
			blocks: [
				{ id: 'b0', kind: 'para', path: ['l', 'i0'] },
				{ id: 'b1', kind: 'para', path: ['l', 'i1'] }
			],
			containers: [LIST, { id: 'i0', kind: 'item' }, { id: 'i1', kind: 'item' }]
		}
	);
	return doc;
};

/** `n` peers over a table with a block after it: the first deletes that block as the second types
 *  into it, and neither has heard the other. Merged, the text stands beside the table's slot, which
 *  a repair that inserts splits off. */
function typedBesideATable(n: number, leader?: number): Peer[] {
	const all = peers(
		n,
		() => {
			const doc = example();
			doc.replace({}, core.importMarkdown('lead\n\n| h |\n| - |\n\ntail').content);
			return doc;
		},
		quill(),
		leader
	);
	const [a, b] = all;
	const slot = Array.from(body(a).text).indexOf('￼');
	edit(a.doc, {}, [{ retain: slot + 1 }, { delete: '\ntail'.length }]);
	a.binding.push();
	edit(b.doc, {}, [{ retain: slot + 2 }, { insert: 'typed ' }]);
	b.binding.push();
	return all;
}

describe('content', () => {
	it('two items added to one list at once stay one list', () => {
		const [a, b] = peers(2, listDoc);
		const add = (p: Peer, at: number, word: string) => {
			p.doc.apply(
				{},
				{
					steps: [
						{ container: { id: `i-${word}`, kind: 'item' } },
						{
							splice: {
								at,
								insert: `\n${word}`,
								blocks: [{ id: `b-${word}`, kind: 'para', path: ['l', `i-${word}`] }]
							}
						}
					]
				}
			);
			p.binding.push();
		};
		add(a, 3, 'alpha');
		add(b, 7, 'beta');
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		const got = body(a);
		expect(got.text).toBe('one\nalpha\ntwo\nbeta');
		expect(got.blocks.map((x) => x.path)).toEqual(
			['i0', 'i-alpha', 'i1', 'i-beta'].map((i) => ['l', i])
		);
	});

	it('a table inserted on a line another client types on keeps one slot and both edits', () => {
		const [a, b] = peers(2, listDoc);
		const table = core.importMarkdown('| h |\n| - |').content.islands![0];
		a.doc.apply(
			{},
			{
				steps: [
					{
						splice: {
							at: 7,
							insert: '\n\uFFFC',
							blocks: [{ id: 'bt', kind: 'para' }],
							islands: [table]
						}
					}
				]
			}
		);
		a.binding.push();
		edit(b.doc, {}, [{ retain: 3 }, { insert: '!' }]);
		b.binding.push();
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		const got = body(a);
		expect(got.islands).toHaveLength(1);
		expect(got.islands![0].id).not.toBe(table.id);
		expect(Array.from(got.text).filter((c) => c === '\uFFFC')).toHaveLength(1);
		expect(got.text).toContain('!');
	});

	it("a client's anchor survives another client's edit and stays its own", () => {
		const [a, b] = peers(2, listDoc);
		a.doc.apply({}, { steps: [{ anchor: { id: 'c1', start: 4, end: 7 } }] });
		a.binding.push();
		edit(b.doc, {}, [{ insert: 'zero ' }]);
		b.binding.push();
		settle([a, b]);
		expect(body(a).anchors).toEqual([{ id: 'c1', start: 9, end: 12 }]);
		expect(body(b).anchors).toBeUndefined();
		expect(body(a).text).toBe(body(b).text);
	});

	it('the leader writes a repair that inserts back, and every client then reads none', () => {
		const inserting = (p: Peer) =>
			project(readField(contentTypes(p.ydoc, contentRoot('main')))).repairs.filter(inserts);
		for (const leader of [undefined, 2, 'elected later'] as const) {
			const [a, b, c] = typedBesideATable(3, typeof leader === 'number' ? leader : undefined);
			settle([a, b, c]);
			if (leader === 'elected later') {
				expect(inserting(a)).toHaveLength(1);
				c.binding.leader = true;
				settle([a, b, c]);
			}
			expect(inserting(a)).toHaveLength(leader === undefined ? 1 : 0);
			expect(snapshot(a.doc)).toBe(snapshot(c.doc));
			expect(snapshot(b.doc)).toBe(snapshot(c.doc));
			expect([a, b, c].flatMap((p) => p.errors)).toEqual([]);
		}
	});

	it('text split off a table by repair is not split twice by two clients typing', () => {
		const [a, b] = typedBesideATable(2);
		settle([a, b]);
		const blocks = body(a).blocks.length;
		edit(a.doc, {}, [{ insert: 'A ' }]);
		a.binding.push();
		edit(b.doc, {}, [{ insert: 'B ' }]);
		b.binding.push();
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		expect(body(a).blocks).toHaveLength(blocks);
	});
	it('Enter at the start of a block another client re-kinds keeps that kind on the text', () => {
		const [a, b] = peers(2, withBody('one\ntwo'));
		a.doc.apply({}, { steps: [{ setBlock: { id: 'b1', kind: 'heading', attrs: { level: 2 } } }] });
		a.binding.push();
		b.doc.splitBlock({}, 4, { id: 'bn' });
		b.binding.push();
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		expect(body(a).text).toBe('one\n\ntwo');
		expect(body(a).blocks.map((x) => [x.id, x.kind])).toEqual([
			['b0', 'para'],
			['bn', 'para'],
			['b1', 'heading']
		]);
	});

	it('text typed before a repeat of itself is written where it was typed', () => {
		const [a, b] = peers(2, withBody('see the cat'));
		a.doc.apply({}, { steps: [{ splice: { at: 4, delete: 'the cat', insert: '' } }] });
		a.binding.push();
		b.doc.apply({}, { steps: [{ splice: { at: 4, insert: 'the big ' } }] });
		b.binding.push();
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		expect(body(a).text).toBe('see the big ');
	});

	it('hands the host the delta a remote edit made', () => {
		const [a, b] = peers(2, listDoc);
		edit(b.doc, {}, [{ retain: 2 }, { insert: 'xy' }]);
		b.binding.push();
		deliver(a);
		const [change] = a.changes;
		const { delta } = change.content.find((c) => c.addr.card === undefined && !c.addr.field)!;
		expect(delta).toEqual({ ops: [{ retain: 2 }, { insert: 'xy' }] });
	});
});

describe('cards', () => {
	it('a card moved while another client edits it keeps the edit', () => {
		const [a, b] = peers(2, example);
		a.doc.moveCard(0, 2);
		a.binding.push({ op: 'move', from: 0, to: 2 });
		edit(b.doc, { card: 0 }, [{ insert: 'moved ' }]);
		b.binding.push();
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		expect(a.doc.card(2).kind).toBe('section');
		expect(body(a, 2).text.startsWith('moved ')).toBe(true);
	});

	it('a remote insert arrives as a card op with the card whole', () => {
		const [a, b] = peers(2, example);
		const card = quill().seedCard('note', b.doc.seedOverlay('note'))!;
		b.doc.unchecked.insertCard(card, 1);
		b.binding.push({ op: 'insert', at: 1 });
		deliver(a);
		expect(a.changes.at(-1)!.cards).toEqual([{ op: 'insert', at: 1 }]);
		expect(a.doc.card(1).kind).toBe('note');
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
	});

	it('two cards placed at once take one $id each, the same on every client', () => {
		const [a, b] = peers(2, example);
		for (const p of [a, b]) {
			p.doc.unchecked.insertCard(quill().seedCard('note', p.doc.seedOverlay('note'))!, 0);
			p.binding.push({ op: 'insert', at: 0 });
		}
		expect(a.doc.card(0).id).toBe(b.doc.card(0).id);
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		const ids = a.doc.cards.map((c) => c.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const p of [a, b])
			p.binding.ids.forEach((name, i) =>
				expect(p.ydoc.getMap(name).get('$id')).toBe(p.doc.card(i).id)
			);
		expect([a, b].flatMap((p) => p.errors)).toEqual([]);
	});

	it('merges what two peers write in one card title, and drops an emptied one', () => {
		const [a, b] = peers(2, example);
		const title = { card: 1, field: 'title' };
		edit(a.doc, title, [{ insert: 'Aside' }]);
		a.binding.push();
		settle([a, b]);
		expect(b.doc.card(1).title?.text).toBe('Aside');

		edit(a.doc, title, [{ insert: 'An ' }]);
		edit(b.doc, title, [{ retain: 5 }, { insert: ' on paper' }]);
		a.binding.push();
		b.binding.push();
		settle([a, b]);
		for (const p of [a, b]) expect(p.doc.card(1).title?.text).toBe('An Aside on paper');

		a.doc.removeField(title);
		a.binding.push();
		settle([a, b]);
		expect(b.doc.card(1).title).toBeUndefined();
	});

	it('keeps $ext local', () => {
		const [a, b] = peers(2, example);
		a.doc.storeExt({ card: 1 }, { editor: { tips: false } });
		a.binding.push();
		settle([a, b]);
		expect(b.doc.getExt({ card: 1 })).toBeUndefined();
	});

	it('an edit racing a retype to a kind without the field lands, and the field keeps its root', () => {
		const [a, b] = peers(2, example);
		const at = a.doc.cards.findIndex((c) => c.kind === 'section');
		const lead = { card: at, field: 'lead' };
		edit(a.doc, lead, [{ insert: 'a ' }]);
		a.binding.push();
		const was = b.doc.card(at);
		b.doc.removeCard(at);
		b.doc.unchecked.insertCard({ ...was, kind: 'signoff' }, at);
		b.binding.push();
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		expect(b.doc.card(at).kind).toBe('signoff');
		expect((a.doc.getStored(lead) as Content).text.startsWith('a ')).toBe(true);
		const now = a.doc.card(at);
		a.doc.removeCard(at);
		a.doc.unchecked.insertCard({ ...now, kind: 'section' }, at);
		a.binding.push();
		settle([a, b]);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		expect(b.doc.read(lead).text.startsWith('a ')).toBe(true);
		expect(a.errors).toEqual([]);
		expect(b.errors).toEqual([]);
	});
});

describe('the bibliography', () => {
	const ROE = '@book{roe, title = {On Lines}}';
	const DOE = '@misc{doe, title = {Two}}';
	const cited = () => {
		const doc = example();
		doc.setBibliography(`${ROE}\n`);
		return doc;
	};

	it('keeps a work each of two clients added at once, and tells the host', () => {
		const [a, b] = peers(2, cited);
		a.doc.setBibliography(`${ROE}\n\n${DOE}\n`);
		b.doc.setBibliography(`${ROE.replace('Lines', 'Edges 🎉')}\n`);
		a.binding.push();
		b.binding.push();
		settle([a, b]);
		for (const p of [a, b]) {
			expect(p.doc.bibliography).toBe(`${ROE.replace('Lines', 'Edges 🎉')}\n\n${DOE}\n`);
			expect(p.changes).toEqual([{ cards: [], fields: ['document'], content: [] }]);
			expect(p.errors).toEqual([]);
		}
		a.doc.setBibliography(null);
		a.binding.push();
		settle([a, b]);
		expect(b.doc.bibliography).toBeUndefined();
	});

	it('reaches a client that joins, and is read past an embed a peer put in it', () => {
		const [a, b] = peers(2, cited);
		b.ydoc.transact(() => b.ydoc.getText('$bibliography').insertEmbed(3, { x: 1 }));
		settle([a, b]);
		expect(a.doc.bibliography).toBe(`${ROE}\n`);
		a.doc.setBibliography(DOE);
		a.binding.push();
		const late = quill().emptyDocument();
		bindDocument({ doc: late, quill: quill(), ydoc: a.ydoc, leader: false });
		expect(late.bibliography).toBe(DOE);
	});
});

describe('a card’s label', () => {
	it('reaches every client and one that joins, one of two written at once, and tells the host', () => {
		const [a, b] = peers(2, example);
		a.doc.setCardLabel(0, 'sec:one');
		b.doc.setCardLabel(0, 'sec:two');
		a.binding.push();
		b.binding.push();
		settle([a, b]);
		expect(['sec:one', 'sec:two']).toContain(a.doc.card(0).label);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
		expect([a, b].flatMap((p) => p.changes)).toEqual([{ cards: [], fields: [0], content: [] }]);
		const late = quill().emptyDocument();
		bindDocument({ doc: late, quill: quill(), ydoc: a.ydoc, leader: false });
		expect(snapshot(late)).toBe(snapshot(a.doc));
		a.doc.setCardLabel(0, null);
		a.binding.push();
		settle([a, b]);
		expect(b.doc.card(0).label).toBeUndefined();
	});

	it('is held where it is none, on a card already there and on one that arrives', () => {
		const [a, b] = peers(2, example);
		b.ydoc.getMap(a.binding.ids[0]).set('$label', 'not one');
		settle([a, b]);
		expect([a.errors.length, a.binding.holding, a.doc.card(0).label]).toEqual([1, true, undefined]);
		a.binding.push();
		expect(a.ydoc.getMap(a.binding.ids[0]).get('$label')).toBe('not one');
		const late = quill().emptyDocument();
		const errors: unknown[] = [];
		const joined = bindDocument({
			doc: late,
			quill: quill(),
			ydoc: a.ydoc,
			leader: false,
			onError: (e) => errors.push(e)
		});
		expect([errors.length, joined.holding, late.cardCount]).toEqual([1, true, a.doc.cardCount]);
		b.ydoc.getMap(a.binding.ids[0]).set('$label', 'sec:one');
		settle([a, b]);
		expect([a.binding.holding, a.doc.card(0).label]).toEqual([false, 'sec:one']);
	});
});

describe('a remote value the Document refuses', () => {
	it('stays in Y as it is, and a local edit does not revert it', () => {
		const [a, b] = peers(2, example);
		b.ydoc.transact(() => b.ydoc.getMap('main').set('bad-name', 1));
		settle([a, b]);
		expect(a.errors).toHaveLength(1);
		edit(a.doc, {}, [{ insert: 'a ' }]);
		a.binding.push();
		settle([a, b]);
		expect(a.ydoc.getMap('main').get('bad-name')).toBe(1);
		expect(b.ydoc.getMap('main').get('bad-name')).toBe(1);
		expect(snapshot(a.doc)).toBe(snapshot(b.doc));
	});

	it.each(['here', 'by another client'])('lets it go with its card, removed %s', (where) => {
		const [a, b] = peers(2, example);
		const id = a.binding.ids[0];
		b.ydoc.transact(() => b.ydoc.getMap(id).set('bad-name', 1));
		deliver(a);
		expect([a.binding.holding, a.turns]).toEqual([true, [true]]);
		const by = where === 'here' ? a : b;
		by.doc.removeCard(0);
		by.binding.push({ op: 'remove', at: 0 });
		deliver(a);
		expect([a.binding.holding, a.turns]).toEqual([false, [true, false]]);
	});

	it('in the card list stops the binding, which says so', () => {
		const [a, b] = peers(2, example);
		b.ydoc.transact(() => {
			b.ydoc.getMap('bad').set('$kind', 'Not A Kind!');
			b.ydoc.getArray<string>('$cards').insert(0, ['bad']);
		});
		deliver(a);
		expect(a.errors.at(-1)).toBeInstanceOf(Diverged);
		const before = Y.encodeStateVector(a.ydoc);
		edit(a.doc, {}, [{ insert: 'a ' }]);
		expect(a.binding.push()).toEqual([]);
		expect(Y.encodeStateVector(a.ydoc)).toEqual(before);
	});

	it('a host that throws on a remote change hears it through onError, and keeps receiving', () => {
		const q = quill();
		const seed = seedDocument(example(), q);
		const [x, y] = [new Y.Doc(), new Y.Doc()];
		Y.applyUpdate(x, seed);
		Y.applyUpdate(y, seed);
		const errors: unknown[] = [];
		const doc = example();
		bindDocument({
			doc,
			quill: q,
			ydoc: x,
			leader: true,
			onRemote: () => {
				throw new Error('host');
			},
			onError: (e) => errors.push(e)
		});
		const other = example();
		const binding = bindDocument({ doc: other, quill: q, ydoc: y, leader: true });
		for (const word of ['one ', 'two ']) {
			edit(other, {}, [{ insert: word }]);
			binding.push();
			Y.applyUpdate(x, Y.encodeStateAsUpdate(y, Y.encodeStateVector(x)));
		}
		expect(errors.map((e) => (e as Error).message)).toEqual(['host', 'host']);
		expect((doc.getStored({}) as Content).text.startsWith('two one ')).toBe(true);
	});
});

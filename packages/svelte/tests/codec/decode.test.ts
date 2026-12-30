// Decode: idempotence up to normalization, overlapping-mark inline splits, island
// round-trip, the one-line and plain constraints, and the href gate the link mark
// renders through (its DOM is asserted where a DOM exists, `visual/tips.svelte.test.ts`).
import { describe, it, expect } from 'vitest';
import {
	decode,
	fitsInline,
	fitsLeaf,
	pmToContent,
	rendersHref,
	blockSchema
} from '$lib/core/codec';
import type { Content } from '@quillmark/wasm';
import { md, normalize, contentEqual, bodyContent } from './_util.js';

/** decode → pmToContent, both sides normalized through the real content. */
function reContent(rt: Content): Content {
	return normalize(pmToContent(decode(rt, blockSchema)));
}

// The shapes the generated corpus (`roundtrip.test.ts`) does not reach: lists nested
// three deep, the marks it never writes, an overlap, and the fixture's own content.
describe('decode idempotence (up to normalization)', () => {
	it.each([
		['deepMixed', md('1. one\n    - bullet\n        1. deep\n2. two')],
		['overlap', md('**bold _both_ italic**')],
		['strike', md('~~struck~~ and plain')],
		['underline', md('<u>underlined</u> text')],
		['realBody', bodyContent()]
	])('%s', (_, rt) => {
		expect(contentEqual(reContent(rt), normalize(rt))).toBe(true);
	});
});

describe('island round-trip (id preserved)', () => {
	it('image (inline island) survives decode → pmToContent → normalize', () => {
		const rt = md('![alt text](img.png)');
		expect(rt.islands![0].type).toBe('image');
		// Alone on its line and still inline: the island's type, not the line, says block.
		const decoded = decode(rt, blockSchema);
		expect(decoded.child(0).type.name).toBe('paragraph');
		expect(decoded.child(0).child(0).type.name).toBe('island_inline');
		const back = pmToContent(decoded);
		expect(back.islands).toHaveLength(1);
		expect(back.islands![0].type).toBe('image');
		expect(back.islands![0].id).toBe(rt.islands![0].id);
		expect(back.text).toContain('￼');
		expect(contentEqual(normalize(back), normalize(rt))).toBe(true);
	});
});

// A footnote and an equation are atoms a block leaf edits beside, and an island of a type
// this build does not know is held (`fitsLeaf`).
describe('footnotes and equations', () => {
	const block = { inline: false, plaintext: false, islands: true };
	it.each([
		['footnote', md('Noted[^1] here.\n\n[^1]: The **note**.')],
		['math', md('Inline $x^2$ and $$\\frac{a}{b}$$ here.')]
	])('a %s island decodes inline and survives decode → pmToContent whole', (type, rt) => {
		expect(rt.islands!.map((island) => island.type)).toEqual(
			type === 'math' ? ['math', 'math'] : ['footnote']
		);
		const decoded = decode(rt, blockSchema);
		expect(decoded.child(0).type.name).toBe('paragraph');
		const back = pmToContent(decoded);
		expect(back.islands).toEqual(rt.islands);
		expect(contentEqual(normalize(back), normalize(rt))).toBe(true);
		expect(fitsLeaf(rt, block)).toBe(true);
		expect(fitsLeaf(rt, { ...block, islands: false })).toBe(type === 'math');
	});
});

// A font family is edited: a PM mark carries it, a table cell's included, so a commit
// stores it back.
describe('a font family', () => {
	it('survives decode → pmToContent', () => {
		const rt = md('a <qm-span family="Carlito">**set**</qm-span> run');
		const back = pmToContent(decode(rt, blockSchema));
		expect(contentEqual(normalize(back), normalize(rt))).toBe(true);
	});
});

describe('one-line / plain constraints', () => {
	it('fitsInline admits one plain paragraph and refuses what the inline decode drops', () => {
		expect(fitsInline(md(''))).toBe(true);
		expect(fitsInline(md('plain **bold** end'))).toBe(true);
		for (const src of ['a\n\nb', 'one  \ntwo', '- one\n- two', '- one', '# Title', '> quoted']) {
			expect(fitsInline(md(src)), src).toBe(false);
		}
	});

	it('fitsInline admits the trailing newline a YAML block scalar keeps, and nothing past it', () => {
		const plain = (text: string): Content => ({
			text,
			blocks: text.split('\n').map((_, i) => ({ id: `b${i}`, kind: 'para' }))
		});
		expect(fitsInline(plain('one line\u2028'))).toBe(true);
		expect(fitsInline(plain('one line\n'))).toBe(true);
		expect(fitsInline(plain('one\u2028two'))).toBe(false);
		expect(fitsInline(plain('one\u2028\u2028'))).toBe(false);
		expect(fitsInline(plain('one\ntwo'))).toBe(false);
		expect(fitsInline(plain('one\ntwo\n'))).toBe(false);
	});
});

// Two adjacent containers of one shape are two containers: their ids tell them apart,
// so a decode that merged them would re-encode one.
describe('adjacent sibling containers', () => {
	const list = { kind: 'list', attrs: { ordered: false, start: 1 } } as const;
	const twoLists: Content = {
		text: 'a\nb\nc',
		blocks: [
			{ id: 'b0', kind: 'para', path: ['l0', 'i0'] },
			{ id: 'b1', kind: 'para', path: ['l0', 'i1'] },
			{ id: 'b2', kind: 'para', path: ['l1', 'i2'] }
		],
		containers: [
			{ id: 'l0', ...list },
			{ id: 'i0', kind: 'item' },
			{ id: 'i1', kind: 'item' },
			{ id: 'l1', ...list },
			{ id: 'i2', kind: 'item' }
		]
	};
	const twoQuotes: Content = {
		text: 'a\nb',
		blocks: [
			{ id: 'b0', kind: 'para', path: ['q0'] },
			{ id: 'b1', kind: 'para', path: ['q1'] }
		],
		containers: [
			{ id: 'q0', kind: 'quote' },
			{ id: 'q1', kind: 'quote' }
		]
	};

	it('round-trips through the content', () => {
		for (const rt of [twoLists, twoQuotes]) {
			const canon = normalize(rt);
			expect(contentEqual(normalize(pmToContent(decode(canon, blockSchema))), canon)).toBe(true);
		}
	});
});

describe('mark-set run keying', () => {
	it('does not alias a link url containing `|` with a mark set', () => {
		// url "a|strong" on [0,1) next to {link "a", strong} on [1,2): the two mark
		// sets must key differently, or the runs merge and the second set is dropped.
		const rt: Content = {
			text: 'ab',
			blocks: [{ id: 'b0', kind: 'para' }],
			marks: [
				{ start: 0, end: 1, type: 'link', attrs: { url: 'a|strong' } } as never,
				{ start: 1, end: 2, type: 'link', attrs: { url: 'a' } } as never,
				{ start: 1, end: 2, type: 'strong' } as never
			],
			islands: []
		};
		const para = decode(rt, blockSchema).child(0);
		expect(para.childCount).toBe(2);
		expect(para.child(0).marks.map((m) => [m.type.name, m.attrs.href])).toEqual([
			['link', 'a|strong']
		]);
		const second = para
			.child(1)
			.marks.map((m) => m.type.name)
			.sort();
		expect(second).toEqual(['link', 'strong']);
		expect(para.child(1).marks.find((m) => m.type.name === 'link')?.attrs.href).toBe('a');
	});
});

describe('the href gate', () => {
	it('reads the scheme a browser would, not the one the string spells', () => {
		// Leading control characters and an embedded tab are dropped before a URL's
		// scheme is parsed, so the test runs on what the navigation resolves to.
		for (const href of [
			'java\tscript:alert(1)',
			'\u0001javascript:alert(1)',
			'JAVASCRIPT:alert(1)'
		])
			expect(rendersHref(href)).toBe(false);
	});
});

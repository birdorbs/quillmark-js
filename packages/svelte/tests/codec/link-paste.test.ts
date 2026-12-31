// @vitest-environment jsdom
// A URL pasted alone at a caret is a link to itself, and over a selection it links the words.
import { describe, it, expect } from 'vitest';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { proseLeafPlugins } from '$lib/core/codec/field.js';
import { blockSchema } from '$lib/core/codec/schema.js';
import { mount, pasteEvent } from './_util.js';

const URL = 'https://birdorbs.com/orders';

function pasted(data: Record<string, string>, type = 'paragraph'): string {
	const view = new EditorView(mount(), {
		state: EditorState.create({
			doc: blockSchema.nodes.doc.create(null, blockSchema.nodes[type]!.create()),
			plugins: proseLeafPlugins(blockSchema, { inline: false })
		})
	});
	view.someProp('handlePaste', (f) => f(view, pasteEvent(data), view.state.doc.slice(0, 0)));
	const out = view.state.doc.toString();
	view.destroy();
	return out;
}

describe('a URL pasted at a caret', () => {
	it.each([URL, 'www.birdorbs.com'])('links %s', (url) => {
		expect(pasted({ 'text/plain': url })).toBe(`doc(paragraph(link("${url}")))`);
	});

	it('is left to the paste where the clipboard has a link, the line is code, or words follow', () => {
		const untouched = 'doc(paragraph)';
		expect(pasted({ 'text/plain': URL, 'text/html': `<a href="${URL}">Orders</a>` })).toBe(
			untouched
		);
		expect(pasted({ 'text/plain': `${URL} today` })).toBe(untouched);
		expect(pasted({ 'text/plain': URL }, 'code_block')).toBe('doc(code_block)');
	});
});

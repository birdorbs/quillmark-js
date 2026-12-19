// @vitest-environment jsdom
import { it } from 'vitest';
import { EditorView } from 'prosemirror-view';
import { NodeSelection, TextSelection } from 'prosemirror-state';
import { undo } from 'prosemirror-history';
import { createField } from '$lib/core/codec';
import { names } from '$lib/core/codec/inline-atoms.js';
import { example, md, mount, quill, viewOf, core } from '../codec/_util.js';

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const store = { store: async () => 'a.png', get: async () => PNG };

const SRC = 'See [@fig-a] and [@tbl-x, col. 2] and [@sec-m].\n\n![alt](a.png)\n\n: Site plan with $x$ and [@tbl-x]. {#fig-a}\n\nAfter.\n';

it('spike: names and captions in the editor', async () => {
	const doc = example();
	doc.replace({}, md(SRC));
	const log = (k: string, v: unknown) => console.log(`SPIKE ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
	log('stored islands', doc.main.body.islands?.map((i) => [i.type, i.props, Object.keys(i.slots ?? {})]));
	names.all = ['fig-a', 'tbl-x', 'sec-m', 'smith2020'];
	names.numbers = { 'fig-a': 'Figure 1', 'tbl-x': 'Table 1' };
	const field = createField({ doc, quill: quill(), addr: {}, container: mount(), attachments: store });
	const view = viewOf(field);
	log('leaf editable', view.editable);
	const islands: string[] = [];
	view.state.doc.descendants((n) => {
		if (n.type.name.startsWith('island')) islands.push(`${n.type.name}:${n.attrs.islandType}`);
	});
	log('pm islands', islands);
	log('ref chips', [...view.dom.querySelectorAll('[data-qm-island="ref"]')].map((e) => e.textContent));
	const capDom = view.dom.querySelector('.qm-image-caption');
	const capView = capDom && (capDom.querySelector('.ProseMirror') as unknown as { pmViewDesc?: unknown }) ? EditorView : null;
	log('caption editor mounted', !!capDom?.querySelector('.ProseMirror'));
	log('caption editor text', capDom?.textContent);
	// Reach the nested view through ProseMirror's DOM back-pointer.
	const nestedDom = capDom?.querySelector('.ProseMirror') as (HTMLElement & { pmViewDesc?: { view?: EditorView } }) | null;
	const nested: EditorView | undefined = (capDom as any)?.qmView;
	log('nested view found', !!nested);
	if (nested) {
		// Type at the caption's start.
		nested.dispatch(nested.state.tr.insertText('Revised ', 1));
		const img = doc.main.body.islands!.find((i) => i.type === 'image')!;
		log('after caption typing: stored caption', img.slots?.caption?.text);
		log('stored caption islands', img.slots?.caption?.islands?.map((i) => [i.id, i.type, i.props]));
		// Insert a reference into the caption.
		const refNode = nested.state.schema.nodes.island_inline.create({ id: 'isl-cap-ref', islandType: 'ref', props: { to: 'sec-m' }, slots: null });
		try {
			nested.dispatch(nested.state.tr.insert(1, refNode));
			const img2 = doc.main.body.islands!.find((i) => i.type === 'image')!;
			log('after ref insert in caption', img2.slots?.caption?.islands?.map((i) => [i.id, i.type, i.props]));
		} catch (e) {
			log('ref insert into caption threw', String(e));
		}
		log('markdown now', JSON.stringify(doc.toMarkdown().replace(/^~~~[\s\S]*?~~~\n/, '')));
		// Undo from the outer view.
		undo(view.state, view.dispatch);
		log('after one outer undo', JSON.stringify(doc.toMarkdown().replace(/^~~~[\s\S]*?~~~\n/, '')));
	}
	// Edit a ref atom's target through its panel.
	let at = -1;
	view.state.doc.descendants((n, pos) => {
		if (at < 0 && n.attrs?.islandType === 'ref') at = pos;
		return at < 0;
	});
	if (at >= 0) {
		view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
		const input = view.dom.querySelector<HTMLInputElement>('.ProseMirror-selectednode .qm-atom-input');
		log('ref panel input', input?.value);
		log('ref picker options', [...(view.dom.querySelectorAll('.ProseMirror-selectednode datalist option') as any)].map((o: HTMLOptionElement) => o.value));
		if (input) {
			input.value = 'tbl-x';
			input.dispatchEvent(new Event('change'));
			log('after ref retarget', doc.toMarkdown().split('\n').find((l) => l.startsWith('See')));
		}
	}
	// Copy-paste a captioned figure: does its label duplicate?
	view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)));
	field.destroy();
});

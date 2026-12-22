// @vitest-environment jsdom
// `<Fill>` as a host mounts it: the preview's verbs under its own, and the props it takes in place.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { Engine, type Document, type LiveSession, type Quill } from '@quillmark/wasm';
import Fill from '$lib/fill/Fill.svelte';
import Preview from '$lib/preview/Preview.svelte';
import { core, loadFixtureTree } from '../helpers/fixtures.js';
import { FakeIO, stubPaintGlobals } from '../helpers/session.js';

type PreviewVerbs = Omit<ReturnType<typeof Preview>, 'keepClear' | '$on' | '$set'>;
type FillVerbs = ReturnType<typeof Fill>;

let quill: Quill;
beforeAll(() => {
	stubPaintGlobals();
	quill = core.Quill.fromTree(loadFixtureTree('sample_form'));
	return () => quill.free();
});

interface Opened {
	doc: Document;
	session: LiveSession;
}
const opened: Opened[] = [];
async function open(): Promise<Opened> {
	const doc = quill.seedDocument();
	const at = { doc, session: await new Engine().open(quill, doc) };
	opened.push(at);
	return at;
}

let mounted: Record<string, unknown> | undefined;
let target: HTMLElement;
function host(props: object): Record<string, unknown> {
	target = document.body.appendChild(document.createElement('div'));
	mounted = mount(Fill, { target, props: props as never }) as Record<string, unknown>;
	flushSync();
	FakeIO.last!.report(true);
	return mounted;
}
afterEach(async () => {
	if (mounted) await unmount(mounted);
	mounted = undefined;
	target.remove();
	for (const { doc, session } of opened.splice(0)) {
		session.free();
		doc.free();
	}
});

const stops = (): number => target.querySelectorAll('.qm-fill-stop').length;

describe('<Fill>', () => {
	it('carries every verb of the preview but the strip its own note takes', async () => {
		const typed = (fill: FillVerbs): PreviewVerbs => fill;
		const first = await open();
		const fill = typed(host({ quill, ...first }) as FillVerbs);
		const preview = mount(Preview, { target, props: { session: first.session } });
		const verbs = Object.keys(preview).filter((k) => k !== 'keepClear');
		expect(verbs).toContain('zoom');
		expect(Object.keys(fill)).toEqual(expect.arrayContaining(verbs));
		await unmount(preview);
	});

	it('takes read-only in place', async () => {
		const props = $state({ quill, ...(await open()), readOnly: true });
		host(props);
		expect(target.querySelector('.qm-page-slot')).not.toBeNull();
		expect(stops()).toBe(0);
		props.readOnly = false;
		flushSync();
		expect(stops()).toBeGreaterThan(0);
	});

	it('takes another document and its session in place, the zoom standing', async () => {
		const [a, b] = [await open(), await open()];
		let props = $state.raw({ quill, ...a });
		const fill = host({
			get quill() {
				return props.quill;
			},
			get doc() {
				return props.doc;
			},
			get session() {
				return props.session;
			}
		}) as FillVerbs;
		const laid = stops();
		fill.setZoom(2);
		const was = quill.reader(a.doc).get('agree');
		props = { quill, ...b };
		flushSync();
		expect(stops()).toBe(laid);
		expect(fill.zoom()).toBe(2);
		target.querySelector<HTMLElement>('[data-field="main.agree"]')!.click();
		expect(quill.reader(b.doc).get('agree')).toBe(true);
		expect(quill.reader(a.doc).get('agree')).toBe(was);
	});
});

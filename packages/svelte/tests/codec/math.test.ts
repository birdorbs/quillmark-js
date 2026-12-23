// @vitest-environment jsdom
// An equation's drawing: typeset where KaTeX reads its TeX, its source where it does not.
import { describe, it, expect, vi } from 'vitest';
import { MathMark } from '$lib/core/codec/math';

/** A mark over `tex` once KaTeX is in. */
async function drawn(tex: string, display = false): Promise<{ mark: MathMark; dom: HTMLElement }> {
	const dom = document.createElement('span');
	const mark = new MathMark(dom);
	mark.set('x', false);
	await vi.waitFor(() => expect(dom.querySelector('.katex')).not.toBeNull());
	mark.set(tex, display);
	return { mark, dom };
}

const typeset = (dom: HTMLElement) =>
	!!dom.querySelector('.katex') && !dom.hasAttribute('data-qm-source');

describe("an equation's drawing", () => {
	it('shows its source until KaTeX is in, then the last TeX it was given', async () => {
		vi.resetModules();
		const fresh = await import('$lib/core/codec/math');
		const dom = document.createElement('span');
		const mark = new fresh.MathMark(dom);
		mark.set('a', false);
		mark.set('b', true);
		expect(dom.textContent).toBe('$$b$$');
		await vi.waitFor(() => expect(typeset(dom)).toBe(true));
		expect(dom.textContent).toBe('b');
	});

	it.each([
		'\\nicefrac{1}{2}',
		'\\mbox{if } x',
		'\\mathbbm{1}',
		'\\lcm(a, b)',
		'a\\mspace{3mu}b',
		'a = b \\label{eq:x}',
		'a &= b \\\\ c &= d',
		'\\begin{multline} a \\\\ b \\end{multline}',
		'\\begin{eqnarray*} a & = & b \\end{eqnarray*}'
	])('typesets %s, which the engine lowers', async (tex) => {
		expect(typeset((await drawn(tex, true)).dom)).toBe(true);
	});

	it('shows the source of TeX it does not read', async () => {
		const { dom } = await drawn('\\nosuch{x}');
		expect(typeset(dom)).toBe(false);
		expect(dom.textContent).toBe('$\\nosuch{x}$');
	});

	it('keeps the last drawing under TeX half typed', async () => {
		const { mark, dom } = await drawn('x^2');
		const before = dom.innerHTML;
		mark.set('x^2 + \\fra', false, true);
		expect(dom.innerHTML).toBe(before);
		mark.set('x^2 + \\fra', false);
		expect(dom.textContent).toBe('$x^2 + \\fra$');
	});

	it('defines nothing one equation leaves for the next', async () => {
		const { mark, dom } = await drawn('\\gdef\\mine{y}\\mine');
		expect(typeset(dom)).toBe(true);
		mark.set('\\mine', false);
		expect(typeset(dom)).toBe(false);
	});
});

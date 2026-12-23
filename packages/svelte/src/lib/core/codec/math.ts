// An equation's drawing. KaTeX and its sheet load with the first equation drawn, so a document with
// none carries neither. A command it does not know draws as its name where it stands, and TeX it
// cannot read at all as its source: the engine alone says what a render takes (INVARIANTS §"An equation is drawn to be read, never to be judged").
import type katex from 'katex';
import type { KatexOptions } from 'katex';

type Katex = typeof katex;

/** What the engine lowers and KaTeX has no name for. */
const MACROS: KatexOptions['macros'] = {
	'\\nicefrac': '{}^{#1}\\!/_{#2}',
	'\\sfrac': '{}^{#1}\\!/_{#2}',
	'\\mbox': '\\text{#1}',
	'\\textsl': '\\textit{#1}',
	'\\mathbbm': '\\mathbb{#1}',
	'\\mathds': '\\mathbb{#1}',
	'\\lcm': '\\operatorname{lcm}',
	'\\mspace': '\\mkern#1',
	'\\label': '\\@secondoftwo{#1}{}'
};

/** The environments likewise, each as one that sets its rows alike. */
const ENVIRONMENTS: Record<string, [begin: string, end: string]> = {
	multline: ['\\begin{gathered}', '\\end{gathered}'],
	multlined: ['\\begin{gathered}', '\\end{gathered}'],
	eqnarray: ['\\begin{array}{rcl}', '\\end{array}']
};

function known(tex: string): string {
	return tex.replace(
		/\\(begin|end)\{(\w+)\*?\}/g,
		(whole, side: string, name: string) =>
			(Object.hasOwn(ENVIRONMENTS, name) && ENVIRONMENTS[name]![side === 'begin' ? 0 : 1]) || whole
	);
}

let loaded: Katex | undefined;
let loading: Promise<Katex | undefined> | undefined;

/** KaTeX, or `undefined` where it could not be fetched, which the next equation tries again. */
function load(): Promise<Katex | undefined> {
	loading ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(
		([module]) => (loaded = module.default),
		() => (loading = undefined)
	);
	return loading;
}

/** `tex` drawn into `into`, or false, leaving `into` as it stood, where KaTeX does not read it. */
function draw(katex: Katex, into: HTMLElement, tex: string, display: boolean): boolean {
	const source = known(tex);
	// The engine takes rows and columns with no environment round them.
	for (const spelled of [source, `\\begin{aligned}${source}\\end{aligned}`]) {
		const drawn = into.ownerDocument.createElement('span');
		katex.render(spelled, drawn, {
			displayMode: display,
			output: 'html',
			strict: false,
			throwOnError: false,
			errorColor: 'var(--_qm-ink-label)',
			maxSize: 20,
			macros: { ...MACROS }
		});
		// The class of TeX it could not read; an unknown command alone draws without it.
		if (drawn.querySelector('.katex-error')) continue;
		into.replaceChildren(...drawn.childNodes);
		return true;
	}
	return false;
}

/** One equation's mark, holding the drawing of the last TeX it was given. */
export class MathMark {
	#tex = '';
	#display = false;

	constructor(readonly dom: HTMLElement) {}

	/**
	 * Draw `tex`: its source until KaTeX is in and where KaTeX does not read it. While it is being
	 * `typed`, TeX that does not read leaves the last drawing standing, so a half-written group
	 * does not flash its source.
	 */
	set(tex: string, display: boolean, typed = false): void {
		this.#tex = tex;
		this.#display = display;
		if (!tex.trim()) return this.#spell();
		if (!loaded) {
			this.#spell();
			void load().then((katex) => {
				if (katex && this.#tex === tex && this.#display === display) this.set(tex, display);
			});
			return;
		}
		if (draw(loaded, this.dom, tex, display)) this.dom.removeAttribute('data-qm-source');
		else if (!typed) this.#spell();
	}

	#spell(): void {
		const fence = this.#display ? '$$' : '$';
		this.dom.textContent = `${fence}${this.#tex}${fence}`;
		this.dom.toggleAttribute('data-qm-source', true);
	}
}

/**
 * The deploy as a reader reaches it: an app the bin laid, served under a subpath and opened in a
 * browser. A client whose assets 404 or whose panes stand past the viewport passes every rule
 * that reads built output as files, and the dev server exhibits neither: it tree-shakes nothing
 * and serves at a root.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load, type Viewport } from '../../../scripts/browser.mjs';
import { serveApp, temp } from './helpers/app.js';

/**
 * Two segments deep, the shape a project page is served at. A client resolving its
 * assets or its quiver against the origin rather than the document's base is whole at a
 * root and blank here.
 */
const PREFIX = '/quillmark-js/app';

/** Both sides of the preset's threshold: two tracks abreast, then one. */
const WIDE: Viewport = { width: 1440, height: 900 };
const NARROW: Viewport = { width: 700, height: 900 };

/** What the page is asked, a handle that never arrives coming back null rather than hanging. */
const SURVEY = `(async () => {
	const deadline = Date.now() + 30000;
	const until = async (find) => {
		for (;;) {
			const found = find();
			if (found) return found;
			if (Date.now() > deadline) return null;
			await new Promise((wake) => setTimeout(wake, 50));
		}
	};
	const shell = await until(() => document.querySelector('.qm-workspace'));
	const picker = await until(() => document.querySelector('.picker'));
	const split = await until(() => document.querySelector('.qm-split'));
	const pane = await until(() => document.querySelector('.qm-pane'));
	const width = (el) => (el === null ? null : el.getBoundingClientRect().width);
	return {
		booted: shell !== null,
		quiverResolved: picker !== null,
		editorMounted: pane !== null,
		viewport: window.innerWidth,
		shellWidth: width(shell),
		splitWidth: width(split),
		search: location.search,
		version: document.querySelector('[data-testid="pick-version"]') !== null
	};
})()`;

interface Survey {
	booted: boolean;
	quiverResolved: boolean;
	editorMounted: boolean;
	viewport: number;
	shellWidth: number | null;
	splitWidth: number | null;
	/** The address bar's query once the surface is up. */
	search: string;
	/** Whether the picker names a version. */
	version: boolean;
}

/** The quill the deployed quiver opens first, canonical. */
let first: string;
/** Opened by a link naming `first` by its name alone. */
let wide: Survey;
/** Opened by a link naming a ref the quiver does not hold. */
let narrow: Survey;
/** The app as `build` lays it by default, with the author's controls off. */
let reader: Picked;

/** What the public app's head names the form, against the labels its page was stamped with. */
const PICKED = `(async () => {
	const deadline = Date.now() + 30000;
	let quill = null;
	while ((quill === null || !location.search.includes('quill=')) && Date.now() < deadline) {
		quill = document.querySelector('[data-testid="pick-quill"], [data-testid="doc-name"]');
		await new Promise((wake) => setTimeout(wake, 50));
	}
	const labels = JSON.parse(document.documentElement.dataset.qmLabels ?? '{}');
	const name = new URLSearchParams(location.search).get('quill')?.split('@')[0];
	const shown = quill?.tagName === 'SELECT' ? quill.selectedOptions[0]?.textContent : quill?.placeholder ?? quill?.textContent;
	return {
		shown: shown?.trim() ?? null,
		label: labels[name]?.title ?? null,
		version: document.querySelector('[data-testid="pick-version"]') !== null
	};
})()`;

interface Picked {
	shown: string | null;
	/** The label stamped for the quill on screen. */
	label: string | null;
	version: boolean;
}

beforeAll(async () => {
	const collection = await temp.collection();
	const publicUrl = await serveApp(collection, PREFIX);
	await writeFile(join(collection, 'app.yaml'), 'web: { author_controls: true }\n');
	const url = await serveApp(collection, PREFIX, ['--drafts']);
	const { quills } = (await (await fetch(`${url}quiver/quiver.json`)).json()) as {
		quills: { name: string; version: string }[];
	};
	const [{ name, version }] = quills as [{ name: string; version: string }];
	first = `${name}@${version}`;
	[wide, narrow, reader] = await Promise.all([
		load<Survey>(`${url}?quill=${name}`, SURVEY, WIDE),
		load<Survey>(`${url}?quill=nope@9.9.9`, SURVEY, NARROW),
		load<Picked>(publicUrl, PICKED, WIDE)
	]);
});

describe('the built client, served under a subpath', () => {
	it('boots, resolves its quiver against the base it was served at, and mounts a surface', () => {
		for (const page of [wide, narrow]) {
			const where = `at ${page.viewport}px`;
			expect(page.booted, where).toBe(true);
			expect(page.quiverResolved, where).toBe(true);
			expect(page.editorMounted, where).toBe(true);
		}
	});

	it('stands its tracks in the viewport, at both sides of the threshold', () => {
		for (const page of [wide, narrow]) {
			const where = `at ${page.viewport}px`;
			// `inset: 0` pins the shell's box at the viewport whatever its tracks do, so a column
			// sized to its content overflows silently under the shell's `overflow: hidden`.
			expect(page.shellWidth, `the shell is the viewport ${where}`).toBeCloseTo(page.viewport, 0);
			expect(page.splitWidth, `the tracks sum to the shell ${where}`).toBeCloseTo(
				page.shellWidth ?? 0,
				0
			);
		}
	});

	// A ref the quiver does not hold opens the catalog's first, the address bar corrected
	// to what is on screen.
	it('opens the quill a link names, and says which one is on screen', () => {
		expect(wide.search).toBe(`?quill=${first}`);
		expect(narrow.search).toBe(`?quill=${first}`);
	});

	// The public app names the form by its title, and an author by the name they edit.
	it("names a form by its title and hides its version in the public app, and not on the author's page", () => {
		expect(reader.label).not.toBeNull();
		expect(reader.shown).toBe(reader.label);
		expect(reader.version).toBe(false);
		expect(wide.version).toBe(true);
	});
});

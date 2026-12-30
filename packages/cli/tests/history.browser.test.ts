/**
 * The top bar's undo and redo: they answer for the document as it opened, and a press keeps the
 * caret in the field it is in, so a phone's keyboard stays up. Only a touch screen has them, and a
 * phone draws undo alone, which held offers redo.
 */

import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const TABLET = { ...WINDOW, touch: true };
const PHONE = { width: 390, height: 844, touch: true };

const TYPED = ' taken-back';

/** What the arrows offer, and whether the document holds what was typed. */
const SEEN = `{
	undo: !by('history-undo').disabled,
	redo: !by('history-redo').disabled,
	holds: holds(${JSON.stringify(TYPED)}),
	caret: document.activeElement?.closest('[contenteditable="true"]') !== null
}`;

const REST = inPage(`return ${SEEN};`);

/** Where a real press on the arrow lands, once it has something to do. */
const AT = (id: string): string =>
	inPage(`
	const at = await until(() => !by('${id}').disabled && by('${id}'));
	const { x, y, width, height } = at.getBoundingClientRect();
	return { x: x + width / 2, y: y + height / 2 };
`);

const AFTER = (holds: boolean): string =>
	inPage(`await until(() => holds(${JSON.stringify(TYPED)}) === ${holds}); return ${SEEN};`);

it('takes typing back and puts it forward from the arrows, the caret staying in the text', async () => {
	await visit(await serveApp(await temp.collection()), TABLET, async (page) => {
		await page.evaluate(AIM);
		expect(await page.evaluate(REST), 'nothing to take back as it opens').toEqual({
			undo: false,
			redo: false,
			holds: false,
			caret: true
		});
		await page.type(TYPED);
		await page.click(await page.evaluate(AT('history-undo')));
		expect(await page.evaluate(AFTER(false)), 'undo').toMatchObject({
			redo: true,
			holds: false,
			caret: true
		});
		await page.click(await page.evaluate(AT('history-redo')));
		expect(await page.evaluate(AFTER(true)), 'redo').toMatchObject({
			undo: true,
			redo: false,
			holds: true,
			caret: true
		});
	});
});

const DRAWN = inPage(`
	return ['history-undo', 'history-redo'].map((id) => by(id)?.checkVisibility() ?? false);
`);

const HELD = inPage(`
	return {
		open: by('history-menu-redo').checkVisibility(),
		holds: holds(${JSON.stringify(TYPED)})
	};
`);

it('redoes on a phone from the menu a hold on undo opens, the hold itself undoing nothing', async () => {
	await visit(await serveApp(await temp.collection()), PHONE, async (page) => {
		await page.evaluate(AIM);
		expect(await page.evaluate(DRAWN)).toEqual([true, false]);
		await page.type(TYPED);
		const undo = await page.evaluate<{ x: number; y: number }>(AT('history-undo'));
		await page.click(undo, 700);
		await page.evaluate(AT('history-menu-undo'));
		expect(await page.evaluate(HELD), 'held').toEqual({ open: true, holds: true });
		await page.click(await page.evaluate(AT('history-menu-undo')));
		await page.evaluate(AFTER(false));
		expect(await page.evaluate(HELD), 'undone').toEqual({ open: false, holds: false });
		await page.click(undo, 700);
		await page.click(await page.evaluate(AT('history-menu-redo')));
		expect(await page.evaluate(AFTER(true)), 'redone').toMatchObject({ holds: true, caret: true });
	});
});

it('draws no arrows under a mouse', async () => {
	await visit(await serveApp(await temp.collection()), WINDOW, async (page) => {
		await page.evaluate(AIM);
		expect(await page.evaluate(DRAWN)).toEqual([false, false]);
	});
});

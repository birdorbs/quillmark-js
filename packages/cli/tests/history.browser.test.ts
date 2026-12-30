/**
 * The top bar's undo and redo: they answer for the document as it opened, and a press keeps the
 * caret in the field it is in, so a phone's keyboard stays up. A narrow bar draws redo only once
 * there is something to redo.
 */

import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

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
	await visit(await serveApp(await temp.collection()), WINDOW, async (page) => {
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

/** Whether redo is drawn, and where undo stands. */
const DRAWN = inPage(`return {
	redo: by('history-redo').checkVisibility({ visibilityProperty: true }),
	undo: by('history-undo').getBoundingClientRect().x
};`);

it('draws redo on a phone only while there is something to redo, undo staying where it is', async () => {
	const phone = { width: 390, height: 844 };
	await visit(await serveApp(await temp.collection()), phone, async (page) => {
		await page.evaluate(AIM);
		const before = await page.evaluate<{ redo: boolean; undo: number }>(DRAWN);
		expect(before.redo).toBe(false);
		await page.type(TYPED);
		await page.click(await page.evaluate(AT('history-undo')));
		await page.evaluate(AFTER(false));
		expect(await page.evaluate(DRAWN)).toEqual({ redo: true, undo: before.undo });
	});
});

/** The form standing before the preview can (`client/engine.ts`): the app behind a server that
 *  holds the font suite back, which the engine is built over. */

import { createServer } from 'node:http';
import { expect, it, onTestFinished } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { listen } from '../src/serve/static.js';
import { AIM, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const TYPED = ' typed-while-it-loads';

const SEEN = inPage(`
	return {
		opening: by('phase') !== null,
		loading: by('loading') !== null,
		holds: holds('${TYPED}')
	};
`);

const PAINTED = inPage(`
	const painted = await until(() => !by('loading') && document.querySelector('canvas'));
	return { painted: painted !== null, holds: holds('${TYPED}') };
`);

/** The app behind a server that answers the font suite as `suite` settles, dropping the
 *  connection where it rejects. */
async function behind(suite: () => Promise<void>): Promise<string> {
	const app = await serveApp(await temp.collection());
	const slow = createServer((req, res) => {
		void (async () => {
			if (req.url!.endsWith('.ttf')) await suite();
			const answer = await fetch(new URL(req.url!, app), { method: req.method! });
			res.writeHead(answer.status, {
				'content-type': answer.headers.get('content-type') ?? 'application/octet-stream'
			});
			res.end(Buffer.from(await answer.arrayBuffer()));
		})().catch(() => res.destroy());
	});
	onTestFinished(() => void slow.close());
	return `http://127.0.0.1:${await listen(slow, 0, '127.0.0.1')}/`;
}

it('takes typing while the preview still loads', async () => {
	let release = (): void => {};
	const held = new Promise<void>((ok) => (release = ok));
	onTestFinished(() => release());

	await visit(await behind(() => held), WINDOW, async (page) => {
		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		expect(await page.evaluate(SEEN)).toEqual({ opening: false, loading: true, holds: true });
		release();
		expect(await page.evaluate(PAINTED)).toEqual({ painted: true, holds: true });
	});
});

it('asks again for a preview that did not load, over what was typed', async () => {
	let down = true;
	const url = await behind(async () => {
		if (down) throw new Error('down');
	});

	await visit(url, WINDOW, async (page) => {
		expect(await page.evaluate(inPage(`return (await until(() => by('again'))) !== null;`))).toBe(
			true
		);
		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		down = false;
		await page.evaluate(inPage(`by('again').click();`));
		expect(await page.evaluate(PAINTED)).toEqual({ painted: true, holds: true });
		expect(await page.evaluate(inPage(`return by('again') === null;`))).toBe(true);
	});
});

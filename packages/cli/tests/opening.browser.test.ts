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

it('takes typing while the preview still loads', async () => {
	const app = await serveApp(await temp.collection());
	let release = (): void => {};
	const held = new Promise<void>((ok) => (release = ok));
	const slow = createServer((req, res) => {
		void (async () => {
			if (req.url!.endsWith('.ttf')) await held;
			const answer = await fetch(new URL(req.url!, app), { method: req.method! });
			res.writeHead(answer.status, {
				'content-type': answer.headers.get('content-type') ?? 'application/octet-stream'
			});
			res.end(Buffer.from(await answer.arrayBuffer()));
		})().catch(() => res.destroy());
	});
	onTestFinished(() => {
		release();
		slow.close();
	});
	const url = `http://127.0.0.1:${await listen(slow, 0, '127.0.0.1')}/`;

	await visit(url, WINDOW, async (page) => {
		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		expect(await page.evaluate(SEEN)).toEqual({ opening: false, loading: true, holds: true });
		release();
		expect(await page.evaluate(PAINTED)).toEqual({ painted: true, holds: true });
	});
});

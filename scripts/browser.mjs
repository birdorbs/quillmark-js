// One page loaded in a real browser over the debugging protocol, with Node's own `WebSocket` as
// the transport and whatever browser the host has. `packages/cli`'s suite and
// `scripts/harness.mjs` drive pages with it (TESTING.md §Assertions).

import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A Playwright cache, by its own layout: a versioned directory per build. */
function cached() {
	const cache = process.env.PLAYWRIGHT_BROWSERS_PATH;
	if (cache === undefined || !existsSync(cache)) return [];
	// This repository's containers link the binary at the cache's root.
	const paths = [join(cache, 'chromium')];
	for (const entry of readdirSync(cache))
		if (entry.startsWith('chromium-')) paths.push(join(cache, entry, 'chrome-linux', 'chrome'));
	return paths;
}

/**
 * Where a browser is, in the order a host is likely to have one: the override, a
 * Playwright cache, then the package managers' paths on Linux and macOS. CI lands on
 * `/usr/bin/google-chrome`, the runner image shipping Chrome and no cache.
 */
function candidates() {
	return [
		process.env.QUILLMARK_CHROME,
		process.env.CHROME_PATH,
		...cached(),
		'/usr/bin/google-chrome',
		'/usr/bin/google-chrome-stable',
		'/usr/bin/chromium',
		'/usr/bin/chromium-browser',
		'/snap/bin/chromium',
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
		'/Applications/Chromium.app/Contents/MacOS/Chromium'
	].filter((path) => path !== undefined);
}

/** The first candidate that is a binary, or a refusal naming the way out. */
function chrome() {
	const tried = candidates();
	const at = tried.find((path) => existsSync(path) && statSync(path).isFile());
	if (at === undefined)
		throw new Error(
			`no browser found: install Chrome or Chromium, or set QUILLMARK_CHROME to one (tried ${tried.join(', ')})`
		);
	return at;
}

/**
 * `expression` owns its own waiting: the load event fires before a client has fetched
 * anything of its own, so what comes back is whatever the page holds when the
 * expression's promise settles.
 */
export function load(url, expression, viewport) {
	return visit(url, viewport, (page) => page.evaluate(expression));
}

/**
 * One page across steps that a single evaluation cannot span, a reload destroying the
 * context it runs in. `drive` is handed the page, opened at `url`: `evaluate(expression)`
 * answers as `load` does, `reload()` resolves once the page has loaded again,
 * `type(text)` enters text where the page's focus is, as a keyboard does, and
 * `click({ x, y }, hold)` presses there, as a mouse does, for `hold` milliseconds. The
 * profile lives as long as `drive` does, so what the page stored survives its reloads.
 */
export async function visit(url, viewport, drive) {
	const profile = await mkdtemp(join(tmpdir(), 'quillmark-chrome-'));
	const child = spawn(
		chrome(),
		[
			'--headless=new',
			// Containers run as root, where the sandbox refuses to start, and the page
			// loaded is one this process just laid on disk and served to itself.
			'--no-sandbox',
			'--disable-gpu',
			// A scrollbar takes its width out of the viewport, which would leave a caller's
			// widths off by a platform's chrome.
			'--hide-scrollbars',
			`--window-size=${viewport.width},${viewport.height}`,
			`--user-data-dir=${profile}`,
			// The port the OS hands out, printed on stderr with the endpoint.
			'--remote-debugging-port=0',
			'about:blank'
		],
		// Its own process group: a browser is a tree, and killing the parent alone leaves
		// children writing into the profile.
		{ detached: true }
	);
	// Its own group is out of reach of the signal that ends this process, so an exit that
	// skips the `finally` below takes it down here.
	const kill = () => {
		try {
			process.kill(-child.pid, 'SIGKILL');
		} catch {
			// Gone already.
		}
	};
	process.once('exit', kill);

	try {
		const endpoint = await new Promise((ok, no) => {
			let said = '';
			const timer = setTimeout(() => no(new Error(`browser printed no endpoint: ${said}`)), 30_000);
			child.stderr.on('data', (chunk) => {
				said += chunk.toString();
				const match = /ws:\/\/\S+/.exec(said);
				if (match) {
					clearTimeout(timer);
					ok(match[0]);
				}
			});
			child.on('error', no);
		});

		// The endpoint prints before the browser lists its first page, so a busy machine
		// can answer the list empty for a moment.
		const list = new URL('/json/list', endpoint.replace('ws:', 'http:'));
		let page;
		for (const until = Date.now() + 10_000; ;) {
			const targets = await (await fetch(list)).json();
			page = targets.find((t) => t.type === 'page');
			if (page !== undefined) break;
			if (Date.now() > until) throw new Error('the browser opened no page');
			await new Promise((ok) => setTimeout(ok, 50));
		}

		const socket = new WebSocket(page.webSocketDebuggerUrl);
		await new Promise((ok, no) => {
			socket.onopen = ok;
			socket.onerror = () => no(new Error(`cannot reach ${page.webSocketDebuggerUrl}`));
		});

		let last = 0;
		const answers = new Map();
		const events = new Map();
		socket.onmessage = (message) => {
			const said = JSON.parse(String(message.data));
			if (said.id !== undefined) answers.get(said.id)?.(said);
			else if (said.method !== undefined) events.get(said.method)?.();
		};
		// A call the browser refuses answers with `error` in place of `result`: a page that
		// navigated under an evaluation destroys the context it was running in.
		const call = (method, params) =>
			new Promise((ok, no) => {
				const id = ++last;
				answers.set(id, (said) => {
					answers.delete(id);
					if (said.error !== undefined) no(new Error(`${method}: ${said.error.message}`));
					else ok(said.result ?? {});
				});
				socket.send(JSON.stringify({ id, method, params }));
			});
		const fired = (method) => new Promise((ok) => events.set(method, ok));

		await call('Page.enable');
		if (viewport.touch) {
			const { width, height } = viewport;
			const screen = { width, height, deviceScaleFactor: 1, mobile: true };
			await call('Emulation.setDeviceMetricsOverride', screen);
			await call('Emulation.setTouchEmulationEnabled', { enabled: true });
		}
		// Armed before the navigation, the event being the answer to it.
		const arrive = async (method, params) => {
			const loaded = fired('Page.loadEventFired');
			await call(method, params);
			await loaded;
		};
		await arrive('Page.navigate', { url });

		return await drive({
			async evaluate(expression) {
				const answer = await call('Runtime.evaluate', {
					expression,
					awaitPromise: true,
					returnByValue: true
				});
				if (answer.exceptionDetails !== undefined)
					throw new Error(answer.exceptionDetails.exception?.description ?? 'the page threw');
				return answer.result.value;
			},
			reload: () => arrive('Page.reload', {}),
			type: (text) => call('Input.insertText', { text }).then(() => {}),
			async click(at, hold = 0) {
				const press = { ...at, button: 'left', clickCount: 1 };
				await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...press });
				await new Promise((done) => setTimeout(done, hold));
				await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...press });
			}
		});
	} finally {
		process.off('exit', kill);
		// The group, then the wait: a removal racing the tree's last flush finds a
		// directory refilling under it.
		const gone = new Promise((done) =>
			child.exitCode !== null || child.signalCode !== null ? done() : child.once('exit', done)
		);
		kill();
		await gone;
		await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
	}
}

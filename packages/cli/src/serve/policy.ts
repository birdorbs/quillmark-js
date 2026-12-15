/**
 * Who may reach `serve`, as pure decisions: the address it binds, the names it answers, the
 * origins whose pages may call its API, and how often one address may. There is no
 * authentication: a public bind is the operator's to put behind a proxy or a private network
 * (INVARIANTS §"The app").
 */

import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { WARNINGS_HEADER, fail, type Answer } from './operations.js';

/** Whether `host` binds the machine alone. */
export function isLoopback(host: string): boolean {
	const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
	if (bare === 'localhost' || bare === '::1') return true;
	return isIP(bare) === 4 && bare.startsWith('127.');
}

const PREFLIGHT = {
	'access-control-expose-headers': `content-disposition, retry-after, ${WARNINGS_HEADER}`,
	'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS',
	'access-control-allow-headers': 'content-type, accept',
	'access-control-max-age': '600'
};

/** What the API makes of a request's `Origin`: let it through, with the headers to add, or refuse it. */
export type OriginVerdict = { headers: Record<string, string> } | { refused: string };

/**
 * A request with no `Origin` is not a browser's cross-site call and passes; one from the page's
 * own origin passes; one from a listed origin passes with CORS headers; any other is refused, so
 * a page elsewhere cannot spend this server's renders through a visitor's browser.
 */
export function originPolicy(
	allowed: readonly string[]
): (origin: string | undefined, host: string | undefined) => OriginVerdict {
	const listed = new Set(allowed.map((o) => o.replace(/\/+$/, '').toLowerCase()));
	const any = listed.has('*');
	return (origin, host) => {
		if (origin === undefined) return { headers: {} };
		const said = origin.toLowerCase();
		if (host !== undefined && said.replace(/^https?:\/\//, '') === host.toLowerCase())
			return { headers: {} };
		if (any) return { headers: { 'access-control-allow-origin': '*', ...PREFLIGHT } };
		if (listed.has(said))
			return {
				headers: { 'access-control-allow-origin': origin, vary: 'Origin', ...PREFLIGHT }
			};
		return { refused: origin };
	};
}

/** The API's admission: the origin policy. */
export function apiGuard(options: { corsOrigins: readonly string[] }): {
	admit: (req: IncomingMessage) => Answer | undefined;
	headers: (req: IncomingMessage) => Record<string, string>;
} {
	const verdict = originPolicy(options.corsOrigins);
	const of = (req: IncomingMessage): OriginVerdict => verdict(req.headers.origin, req.headers.host);
	return {
		headers: (req) => {
			const v = of(req);
			return 'headers' in v ? v.headers : {};
		},
		admit: (req) => {
			const v = of(req);
			if ('refused' in v)
				return fail(
					403,
					'origin_refused',
					`pages at ${v.refused} may not call this API`,
					'List the origin under api.cors_origins in app.yaml.'
				);
			return undefined;
		}
	};
}

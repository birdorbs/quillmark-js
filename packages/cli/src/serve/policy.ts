/**
 * Who may reach `serve`, as pure decisions: the address it binds, the names it answers, the
 * origins whose pages may call its API, and how often one address may. There is no
 * authentication: a public bind is the operator's to put behind a proxy or a private network
 * (INVARIANTS §"The app").
 */

import { isIP } from 'node:net';

/** Whether `host` binds the machine alone. */
export function isLoopback(host: string): boolean {
	const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
	if (bare === 'localhost' || bare === '::1') return true;
	return isIP(bare) === 4 && bare.startsWith('127.');
}

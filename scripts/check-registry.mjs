// Every published package's version against the registry's copy of it. A version `main` carries
// that the registry does not have is a release that did not land, and the number is spent
// either way, since the next `release-prepare` bumps from it. Run via `npm run check:registry`.
//
// Outside `gate`, since a release PR carries a bump the registry cannot have yet; `registry.yml`
// runs it on a schedule. It asks for the exact version, `latest` being legitimately another
// where a package patches an older line.

import { execFileSync } from 'node:child_process';
import { packages, report } from './workspace.mjs';

/** `{ unknown }` keeps an outage from reading as every release having failed at once. */
function published(spec) {
	try {
		return {
			version: execFileSync('npm', ['view', spec, 'version'], {
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'pipe']
			}).trim()
		};
	} catch (err) {
		const said = `${err.stderr ?? ''}`.trim();
		if (/E404/.test(said)) return { absent: true };
		return { unknown: said || err.message };
	}
}

const errors = [];
const checked = [];

for (const { json } of packages()) {
	if (json.private === true) continue;
	checked.push(json.name);
	const spec = `${json.name}@${json.version}`;
	const answer = published(spec);
	if (answer.unknown !== undefined)
		errors.push(`${spec} could not be read from the registry — npm said: ${answer.unknown}`);
	else if (answer.absent || answer.version !== json.version)
		errors.push(
			`${spec} is on this branch and not on the registry — the release for it never landed`
		);
}

report(
	'Registry drift check',
	errors,
	`Registry OK — ${checked.length} published packages, every version on this branch is on the registry.`
);

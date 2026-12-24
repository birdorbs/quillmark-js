// The public TypeScript surface, held still: every name each published package's `exports`
// entries export with types, and whether it is a value or a type, against the package's
// committed `api.json`. A name that appears, vanishes or changes kind lands only with a
// reviewed diff of the snapshot; a signature that changes under a name is review's. Reads
// `dist/`, so it runs after the build. `npm run check:api -- --write` rewrites the snapshots.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { ROOT, packages, report } from './workspace.mjs';

const WRITE = process.argv.includes('--write');
const COMMAND = 'npm run check:api -- --write';

const errors = [];

const typeOnly = (declaration) =>
	ts.isExportSpecifier(declaration) || ts.isImportSpecifier(declaration)
		? declaration.isTypeOnly || declaration.parent.parent.isTypeOnly
		: ts.isImportClause(declaration) && declaration.isTypeOnly;

/** `value` or `type`: a name is a type where any step from the entry to its declaration is
 *  type-only, or where it ends on a declaration with no value. */
function kindOf(checker, symbol) {
	const { name } = symbol;
	while (symbol.flags & ts.SymbolFlags.Alias) {
		if (symbol.declarations.some(typeOnly)) return 'type';
		symbol = checker.getImmediateAliasedSymbol(symbol);
		if (!symbol?.declarations) throw new Error(`"${name}" does not resolve`);
	}
	return symbol.flags & ts.SymbolFlags.Value ? 'value' : 'type';
}

/** Each entry with types, its names sorted, each to its kind. */
function surfaceOf({ at, json }) {
	const entries = Object.entries(json.exports)
		.filter(([, target]) => target.types)
		.map(([entry, target]) => [entry, join(at, target.types)]);
	for (const [, file] of entries)
		if (!existsSync(file))
			throw new Error(`${relative(ROOT, file)} is not built — run \`npm run build\``);
	const program = ts.createProgram(
		entries.map(([, file]) => file),
		{
			module: ts.ModuleKind.ESNext,
			moduleResolution: ts.ModuleResolutionKind.Bundler,
			target: ts.ScriptTarget.ESNext,
			types: [],
			noEmit: true
		}
	);
	const checker = program.getTypeChecker();
	return Object.fromEntries(
		entries.map(([entry, file]) => {
			const module = checker.getSymbolAtLocation(program.getSourceFile(file));
			const names = checker
				.getExportsOfModule(module)
				.map((symbol) => [symbol.name, kindOf(checker, symbol)])
				.sort(([a], [b]) => (a < b ? -1 : 1));
			return [entry, Object.fromEntries(names)];
		})
	);
}

const lines = (api) =>
	Object.entries(api).flatMap(([entry, names]) => [
		`${entry} (the entry)`,
		...Object.entries(names).map(([name, kind]) => `${entry} ${name} (${kind})`)
	]);

const published = packages().filter(
	({ json }) => !json.private && Object.values(json.exports ?? {}).some((target) => target.types)
);
for (const pkg of published) {
	const at = relative(ROOT, join(pkg.at, 'api.json'));
	try {
		const api = surfaceOf(pkg);
		if (WRITE) {
			writeFileSync(join(ROOT, at), `${JSON.stringify(api, null, '\t')}\n`);
			continue;
		}
		const now = new Set(lines(api));
		const held = new Set(lines(JSON.parse(readFileSync(join(ROOT, at), 'utf8'))));
		const diff = [
			...[...now.difference(held)].map((line) => `+ ${line}`),
			...[...held.difference(now)].map((line) => `- ${line}`)
		];
		if (diff.length)
			errors.push(
				`${pkg.json.name}'s surface differs from ${at}; \`${COMMAND}\` rewrites it once the change is meant\n      ${diff.join('\n      ')}`
			);
	} catch (e) {
		errors.push(`${pkg.json.name}: ${e.message}`);
	}
}

report(
	'check:api',
	errors,
	`check:api: ${published.length} packages ${WRITE ? 'written to' : 'match'} their api.json`
);

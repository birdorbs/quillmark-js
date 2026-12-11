import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { checkDocument, checkQuill, failed, message, relocate, type Checked } from '../check.js';
import { APP_YAML, AppError, readApp } from '../app/config.js';
import { ThemeError, checkTheme } from '../app/theme.js';
import { located } from '../render.js';
import { EXIT, said, toReport } from '../report.js';
import {
	Usage,
	namesDocument,
	quillOfDocument,
	resolveTarget,
	type QuillAt,
	type Target
} from '../quill/target.js';
import {
	formatter,
	indent,
	printed,
	JSON_OPTION,
	type Args,
	type Io,
	type Outcome,
	type Verb,
	QUILL_OR_FOLDER
} from './grammar.js';
import type { Diagnostic } from '@quillmark/wasm';

/** Each quill a target holds, by label. */
function quillsOf(target: Target): QuillAt[] {
	if (target.kind === 'quill') return [target.quill];
	if (target.kind === 'quills') {
		const { quiver, root } = target;
		const names = quiver.quillNames();
		if (names.length === 0) throw new Error(`${join(root, 'quills')} holds no quills`);
		return names.flatMap((name) =>
			quiver.versionsOf(name).map((version) => {
				const ref = `${name}@${version}`;
				return {
					label: ref,
					locate: () => join(root, 'quills', name, version),
					load: () => quiver.getQuill(ref)
				};
			})
		);
	}
	return [];
}

/** What `serve` and `build` would refuse in the working directory's `app.yaml` and its theme. */
async function appNotes(cwd: string): Promise<Diagnostic[]> {
	if (!existsSync(join(cwd, APP_YAML))) return [];
	try {
		const app = await readApp(cwd);
		if (app.web.theme !== undefined)
			checkTheme(await readFile(app.web.theme, 'utf8'), relative(cwd, app.web.theme));
		return [];
	} catch (err) {
		if (!(err instanceof AppError || err instanceof ThemeError)) throw err;
		return [said('error', 'check::app_invalid', err.message.replaceAll(`${cwd}${sep}`, ''))];
	}
}

async function check(args: Args, io: Io): Promise<Outcome> {
	const strict = args.switches.has('--strict');
	const regions = args.switches.has('--regions');
	const [first, ...rest] = args.words;
	const target =
		first === undefined || !namesDocument(first) ? await resolveTarget(first, io.cwd) : undefined;
	const documents = (target === undefined ? args.words : rest).map((d) => resolve(io.cwd, d));
	if (target?.kind === 'document') documents.unshift(target.path);
	if (regions && documents.length === 0) throw new Usage('--regions checks documents: name one');

	const { Engine } = await import('@quillmark/wasm');
	const { loadSuite } = await import('@quillmark/fonts/node');
	// The suite the deployed clients build their engine over.
	const engine = new Engine({ fonts: await loadSuite() });
	const format = await formatter();

	const results: Checked[] = [];
	const notes: Diagnostic[] = [];
	if (target?.kind === 'quills' && existsSync(join(target.root, 'Quiver.yaml')))
		notes.push(
			said(
				'warning',
				'check::quiver_yaml_unread',
				`${relative(io.cwd, join(target.root, 'Quiver.yaml')) || 'Quiver.yaml'} is no longer read`,
				'A directory holding quills/ needs no other file: delete Quiver.yaml.'
			)
		);
	notes.push(...(await appNotes(io.cwd)));
	for (const note of notes) io.err(format(note));
	if (documents.length === 0) {
		for (const quill of quillsOf(target!)) results.push(await checkQuill(engine, quill, io.cwd));
	} else {
		for (const path of documents) {
			let quill: QuillAt;
			if (target?.kind === 'quill') quill = target.quill;
			else {
				let markdown: string;
				try {
					markdown = await readFile(path, 'utf8');
				} catch (err) {
					results.push({
						what: relative(io.cwd, path) || path,
						covered: [],
						diagnostics: [
							{
								severity: 'error',
								code: 'check::unreadable_document',
								message: `the document could not be read: ${message(err)}`
							} as Diagnostic
						]
					});
					continue;
				}
				try {
					quill = await quillOfDocument(
						path,
						markdown,
						io.cwd,
						target?.kind === 'quills' ? target : undefined
					);
				} catch (err) {
					const { isQuillmarkError } = await import('@quillmark/wasm');
					results.push({
						what: relative(io.cwd, path) || path,
						covered: [],
						diagnostics: isQuillmarkError(err)
							? relocate(err.diagnostics, relative(io.cwd, path) || path)
							: [
									{
										severity: 'error',
										code: 'check::unreadable_document',
										message: message(err)
									} as Diagnostic
								]
					});
					continue;
				}
			}
			results.push(await checkDocument(engine, quill, path, io.cwd, regions));
		}
	}

	let passed = 0;
	for (const result of results) {
		const fails = failed(result, strict);
		const covered = result.covered.length > 0 ? ` (${result.covered.join(', ')})` : '';
		const text = printed(result.diagnostics, (d) =>
			format(result.quill === undefined ? d : located(d, result.quill, io.cwd))
		).join('\n');
		if (fails) {
			io.err(
				`FAIL  ${result.what}${strict && !result.diagnostics.some((d) => d.severity === 'error') ? ' — warnings under --strict' : ''}`
			);
			io.err(indent(text));
		} else {
			passed++;
			io.out(`pass  ${result.what}${covered}`);
			if (text !== '') io.out(indent(text));
		}
		if (result.regions !== undefined) {
			const { unreachable, coarse } = result.regions;
			io.out(`  ${unreachable.length} unreachable, ${coarse.length} coarse`);
			for (const field of unreachable) io.out(`    unreachable  ${field}`);
			for (const [field, by] of coarse) io.out(`    coarse       ${field} ← ${by}`);
		}
	}
	io.out(`\n${passed}/${results.length} passed`);
	const ok = passed === results.length && !notes.some((d) => d.severity === 'error' || strict);
	if (passed === results.length && !ok)
		io.err(strict ? 'FAIL  warnings under --strict' : 'FAIL  the app');
	return {
		code: ok ? EXIT.ok : EXIT.wrong,
		report: {
			ok,
			files: [],
			diagnostics: [...notes, ...results.flatMap((r) => r.diagnostics)].map(toReport),
			checked: results.map((r) => ({
				what: r.what,
				ok: !failed(r, strict),
				covered: r.covered,
				diagnostics: r.diagnostics.map(toReport),
				...(r.regions === undefined ? {} : { regions: r.regions })
			}))
		}
	};
}

export const checkVerb: Verb = {
	run: check,
	spec: { switches: ['--strict', '--regions'], words: Infinity },
	summary: ['check', 'Check the quill renders, or documents against its fields'],
	help: [
		'quillmark check: check a quill renders, or documents against its fields.',
		'',
		'Usage: quillmark check [<quill>] [<document.md> ...] [options]',
		'',
		...QUILL_OR_FOLDER,
		"  <document.md>         Documents to check against their quill's fields.",
		'                        Without one, the quill itself is checked: it loads,',
		'                        and its empty document, blank form and example render.',
		'',
		'Options:',
		'      --strict          Fail on warnings too.',
		'      --regions         Also report the filled fields no click on the page',
		'                        reaches.',
		JSON_OPTION,
		'',
		'Exit 0 when everything passes, 1 when something fails, 2 when the command',
		'is wrong.',
		'',
		'Examples:',
		'  quillmark check                     The quill you are in',
		'  quillmark check --strict            The same, failing on warnings, for CI',
		'  quillmark check letter.md memo.md   Two documents against their quills'
	].join('\n')
};

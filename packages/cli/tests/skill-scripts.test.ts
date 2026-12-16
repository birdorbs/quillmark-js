/**
 * The scripts the package ships for an agent building a quill (`skill/scripts/`), spawned as
 * the agent spawns them, over PDFs this package's own `render` wrote and XFA forms written
 * here.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPdf } from './helpers/verbs.js';
import { scratch } from './helpers/collection.js';

const run = promisify(execFile);
const script = (name: string) =>
	fileURLToPath(new URL(`../skill/scripts/${name}.mjs`, import.meta.url));

/** A real Typst backend load and two pages compiled. */
const RENDER_MS = 120_000;

const temp = scratch('quillmark-skill-');
afterEach(() => temp.cleanup());

async function pdfs(): Promise<{ example: string; seed: string }> {
	const root = await temp.collection();
	const out = await temp.dir();
	const one = async (kind: 'example' | 'blank') =>
		(await renderPdf(root, 'showcase', kind, out)).file;
	return { example: await one('example'), seed: await one('blank') };
}

/**
 * A one-page form whose XFA template holds one field. With `NeedsRendering` its page is the
 * placeholder a viewer without XFA shows, the shape of a pure XFA form; without it the page is
 * the form as drawn.
 */
async function xfaForm(needsRendering: boolean, xdp?: string): Promise<string> {
	const template = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/">',
		'<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/">',
		'<subform name="form1" layout="tb">',
		'<pageSet><pageArea name="Page1"><contentArea x="0.25in" y="0.25in" w="8in" h="10.5in"/>',
		'<medium stock="letter" short="8.5in" long="11in"/></pageArea></pageSet>',
		'<subform w="8in" h="10.5in"><field name="award" x="0.3in" y="0.44in" w="3in" h="0.3in">',
		'<ui><textEdit/></ui></field></subform>',
		'</subform>',
		'</template>',
		'</xdp:xdp>'
	].join('\n');
	const content = 'BT /F1 12 Tf 72 720 Td (Please wait...) Tj ET';
	const stream = (body: string) =>
		`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`;
	const objects = [
		`<< /Type /Catalog /Pages 2 0 R /AcroForm 5 0 R${needsRendering ? ' /NeedsRendering true' : ''} >>`,
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>',
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
		'<< /XFA 7 0 R >>',
		stream(content),
		stream(xdp ?? template)
	];
	let pdf = '%PDF-1.7\n';
	const offsets = objects.map((body, index) => {
		const offset = Buffer.byteLength(pdf);
		pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
		return offset;
	});
	const xref = Buffer.byteLength(pdf);
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	const file = join(
		await temp.dir(),
		xdp !== undefined ? 'broken-xfa.pdf' : needsRendering ? 'pure-xfa.pdf' : 'static-xfa.pdf'
	);
	await writeFile(file, pdf);
	return file;
}

const refusal = (name: string, args: string[]) =>
	run(process.execPath, [script(name), ...args]).then(
		() => undefined,
		(error: { code: number; stderr: string }) => error
	);

interface Comparison {
	within: boolean;
	rows: unknown[];
	onlySource: unknown[];
}

describe('compare', () => {
	it(
		'passes a render against itself, pairing every line',
		async () => {
			const { example } = await pdfs();
			const { stdout } = await run(process.execPath, [
				script('compare'),
				example,
				example,
				'--json'
			]);
			const result = JSON.parse(stdout) as Comparison;
			expect(result.within).toBe(true);
			expect(result.rows.length).toBeGreaterThan(0);
			expect(result.onlySource).toEqual([]);
		},
		RENDER_MS
	);

	it(
		'fails the blank page against the filled one, naming the lines it lacks',
		async () => {
			const { example, seed } = await pdfs();
			const failed = await run(process.execPath, [script('compare'), example, seed, '--json']).then(
				() => undefined,
				(error: { code: number; stdout: string }) => error
			);
			expect(failed?.code).toBe(1);
			const result = JSON.parse(failed!.stdout) as Comparison;
			expect(result.within).toBe(false);
			expect(result.onlySource.length).toBeGreaterThan(0);
		},
		RENDER_MS
	);
});

describe('intake', () => {
	it(
		'reads every page with the lines it sets',
		async () => {
			const { example } = await pdfs();
			const { stdout } = await run(process.execPath, [script('intake'), example, '--json']);
			const { pages } = JSON.parse(stdout) as { pages: { lines: unknown[] }[] };
			expect(pages.length).toBeGreaterThan(0);
			expect(pages.flatMap((page) => page.lines).length).toBeGreaterThan(0);
		},
		RENDER_MS
	);
});

describe('a pure XFA form', () => {
	it('is refused by intake, naming the file, rather than measured', async () => {
		const form = await xfaForm(true);
		const failed = await refusal('intake', [form, '--json']);
		expect(failed?.code).toBe(2);
		expect(failed?.stderr).toContain(form);
	});

	it('is refused by compare on either side, naming the file', async () => {
		const form = await xfaForm(true);
		const drawn = await xfaForm(false);
		for (const args of [
			[form, drawn],
			[drawn, form]
		]) {
			const failed = await refusal('compare', args);
			expect(failed?.code).toBe(2);
			expect(failed?.stderr).toContain(form);
		}
	});

	it('is told apart from a form whose drawn page is the form', async () => {
		const form = await xfaForm(false);
		const { stdout } = await run(process.execPath, [script('intake'), form, '--json']);
		const { pages } = JSON.parse(stdout) as { pages: { lines: { text: string }[] }[] };
		expect(pages).toHaveLength(1);
		expect(pages[0].lines.length).toBeGreaterThan(0);
	});

	it('is measured as drawn when its XFA holds no template pdf.js can read', async () => {
		const form = await xfaForm(
			true,
			'<?xml version="1.0"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"></xdp:xdp>'
		);
		const { stdout } = await run(process.execPath, [script('intake'), form, '--json']);
		const { pages } = JSON.parse(stdout) as { pages: { lines: unknown[] }[] };
		expect(pages[0].lines.length).toBeGreaterThan(0);
	});
});

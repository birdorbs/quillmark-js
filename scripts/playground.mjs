// The public playground (playground/README.md): its quills fetched from quillmark, gated, built from the
// worktree's packages, and given the link-preview tags and static files the app does not write.

import { execFileSync } from 'node:child_process';
import {
	copyFileSync,
	cpSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromBuiltDir } from '@quillmark/quiver/node';
import { init, isQuillmarkError } from '@quillmark/wasm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLAYGROUND = join(ROOT, 'playground');
const OUT = join(PLAYGROUND, 'dist');
const SITE = 'https://play.quillmark.dev/';
/** The quillmark commit the playground's quills come from. */
const QUILLMARK = '8902b1e4bf10cd83506d73c86057dfc23cb37d22';
/** The playground's quills that are quillmark's fixtures: the name each is served under, and its fixture. */
const FIXTURES = { invoice: 'invoice', status_report: 'status_report', paper: 'ieee_paper' };

const quillmark = (...args) =>
	execFileSync(process.execPath, [join(ROOT, 'packages/cli/dist/bin/quillmark.js'), ...args], {
		stdio: 'inherit'
	});

const repo = mkdtempSync(join(tmpdir(), 'playground-'));
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: 'inherit' });
try {
	git('init', '--quiet');
	git('fetch', '--quiet', '--depth=1', 'https://github.com/birdorbs/quillmark.git', QUILLMARK);
	git('checkout', '--quiet', 'FETCH_HEAD');
	for (const [name, fixture] of Object.entries(FIXTURES)) {
		const quill = join(PLAYGROUND, 'quills', name);
		rmSync(quill, { recursive: true, force: true });
		cpSync(join(repo, 'crates/fixtures/resources/quills', fixture), quill, { recursive: true });
		for (const version of readdirSync(quill)) {
			const at = join(quill, version, 'Quill.yaml');
			const yaml = readFileSync(at, 'utf8');
			writeFileSync(at, yaml.replace(`name: ${fixture}\n`, `name: ${name}\n`));
		}
	}
} finally {
	rmSync(repo, { recursive: true, force: true });
}

quillmark('check', PLAYGROUND);
quillmark('build', '--config', join(PLAYGROUND, 'app.yaml'), '--out', OUT);

cpSync(join(PLAYGROUND, 'static'), OUT, { recursive: true });
copyFileSync(join(OUT, '404.html'), join(OUT, 'playground.html'));

const preview = (address, image, alt) => `<link rel="canonical" href="${address}" />
		<meta property="og:type" content="website" />
		<meta property="og:url" content="${address}" />
		<meta property="og:image" content="${SITE}${image}" />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
		<meta property="og:image:alt" content="${alt}" />
		<meta name="twitter:card" content="summary_large_image" />
	</head>`;
const index = join(OUT, 'index.html');
const page = readFileSync(index, 'utf8');
if (!page.includes('</head>')) throw new Error(`${index} has no </head> to add the tags before`);
writeFileSync(
	index,
	page.replace('</head>', () =>
		preview(
			SITE,
			'og.png',
			'An invoice in the live editor and as its finished page, beside the words: Data into Documents'
		)
	)
);

// A document's own address: a page that forwards to the app with the document in the fragment.
const { linkDocument } = await import('../packages/cli/dist/serve/operations.js');
const core = await init();
const { status, body } = await linkDocument(
	{
		quiver: await fromBuiltDir(join(OUT, 'quiver')),
		isQuillmarkError,
		parse: (markdown) => core.Document.parse(markdown)
	},
	{ document: readFileSync(join(PLAYGROUND, 'documents/charged-ieee.md'), 'utf8') }
);
if (status !== 200 || body.diagnostics.length > 0)
	throw new Error(`charged-ieee.md: ${JSON.stringify(body, null, 2)}`);
const TITLE = 'Typst’s charged-ieee sample paper in the Quillmark playground';
const ABOUT =
	'The sample paper from Typst’s charged-ieee template, in a live editor. Download it as PDF or Word.';
const target = `/${body.fragment}`.replaceAll('&', '&amp;');
writeFileSync(
	join(OUT, 'charged-ieee.html'),
	`<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<title>${TITLE}</title>
		<meta name="description" content="${ABOUT}" />
		<meta property="og:title" content="${TITLE}" />
		<meta property="og:description" content="${ABOUT}" />
		${preview(
			`${SITE}charged-ieee`,
			'charged-ieee.png',
			'Typst’s charged-ieee sample paper in the live editor and as its finished page, beside the words: Data into Documents'
		)}
	<body>
		<p><a href="${target}">Open the paper in the Quillmark playground</a></p>
		<script>
			location.replace(document.querySelector('a').href);
		</script>
	</body>
</html>
`
);

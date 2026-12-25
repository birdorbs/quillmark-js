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

const HEAD = `<link rel="canonical" href="${SITE}" />
		<meta property="og:type" content="website" />
		<meta property="og:url" content="${SITE}" />
		<meta property="og:image" content="${SITE}og.png" />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
		<meta property="og:image:alt" content="An invoice in the live editor and as its finished page, beside the words: Data into Documents" />
		<meta name="twitter:card" content="summary_large_image" />
	</head>`;
const index = join(OUT, 'index.html');
const page = readFileSync(index, 'utf8');
if (!page.includes('</head>')) throw new Error(`${index} has no </head> to add the tags before`);
writeFileSync(
	index,
	page.replace('</head>', () => HEAD)
);

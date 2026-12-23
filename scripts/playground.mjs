// The public playground (playground/README.md): gated, built from the worktree's packages, and given the
// link-preview tags and static files the app does not write.

import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLAYGROUND = join(ROOT, 'playground');
const OUT = join(PLAYGROUND, 'dist');
const SITE = 'https://play.quillmark.dev/';

const quillmark = (...args) =>
	execFileSync(process.execPath, [join(ROOT, 'packages/cli/dist/bin/quillmark.js'), ...args], {
		stdio: 'inherit'
	});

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
		<meta property="og:image:alt" content="An invoice as a form and as its finished page, beside the words: Turn a document into a form people fill in." />
		<meta name="twitter:card" content="summary_large_image" />
	</head>`;
const index = join(OUT, 'index.html');
const page = readFileSync(index, 'utf8');
if (!page.includes('</head>')) throw new Error(`${index} has no </head> to add the tags before`);
writeFileSync(
	index,
	page.replace('</head>', () => HEAD)
);

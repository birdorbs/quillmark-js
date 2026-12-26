// The public playground (playground/README.md): its quills fetched from quillmark, gated, built from the
// worktree's packages, and given the logo, link-preview tags and static files the app does not write.

import { execFileSync } from 'node:child_process';
import {
	copyFileSync,
	cpSync,
	mkdirSync,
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
import { init } from '@quillmark/wasm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLAYGROUND = join(ROOT, 'playground');
const OUT = join(PLAYGROUND, 'dist');
const SITE = 'https://play.quillmark.dev/';
/** The quillmark commit the playground's quills come from. */
const QUILLMARK = 'bcd6673e502e97a31c0096c9bd4ec223ef035a69';
/** The playground's quills that are quillmark's fixtures: the name each is served under, and its fixture. */
const FIXTURES = { invoice: 'invoice', paper: 'ieee_paper' };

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
copyFileSync(join(ROOT, 'packages/harness/static/favicon.svg'), join(OUT, 'favicon.svg'));

const ICON = '<link rel="icon" href="/favicon.svg" type="image/svg+xml" />';

/** What `og.png` shows. */
const INVOICE =
	'An invoice in the live editor and as its finished page, beside the words: Data into Documents';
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
const APP_ICON = /<link\s+rel="icon"[^>]*>/;
if (!page.includes('</head>')) throw new Error(`${index} has no </head> to add the tags before`);
if (!APP_ICON.test(page)) throw new Error(`${index} has no icon to replace`);
writeFileSync(
	index,
	page.replace(APP_ICON, ICON).replace('</head>', () => preview(SITE, 'og.png', INVOICE))
);

/** Write `/address`, a page that forwards to `target` in the app. */
const forward = (address, target, { title, about, image, alt }) =>
	writeFileSync(
		join(OUT, `${address}.html`),
		`<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<title>${title}</title>
		${ICON}
		<meta name="description" content="${about}" />
		<meta property="og:title" content="${title}" />
		<meta property="og:description" content="${about}" />
		${preview(`${SITE}${address}`, image, alt)}
	<body>
		<p><a href="${target}">Open it in the Quillmark playground</a></p>
		<script>
			location.replace(document.querySelector('a').href);
		</script>
	</body>
</html>
`
	);

for (const name of readdirSync(join(PLAYGROUND, 'quills'))) {
	const words = name.replaceAll('_', ' ');
	forward(name.replaceAll('_', '-'), `/?quill=${name}`, {
		title: `${words[0].toUpperCase()}${words.slice(1)} in the Quillmark playground`,
		about: `Write a${/^[aeiou]/.test(words) ? 'n' : ''} ${words} in a live editor. Download it as PDF or Word.`,
		image: 'og.png',
		alt: INVOICE
	});
}

// The sample paper is a file at the address where the app asks for the document `#d=` names.
await init();
const quiver = await fromBuiltDir(join(OUT, 'quiver'));
const paper = await quiver.getQuill('paper');
const sample = paper.parse(readFileSync(join(PLAYGROUND, 'documents/charged-ieee.md'), 'utf8'));
// The paper numbers its sections from the first level, which a file's text otherwise leaves to titles.
const diagnostics = [...sample.warnings, ...paper.validate(sample)].filter(
	(d) => d.code !== 'parse::stray_heading'
);
if (diagnostics.length > 0)
	throw new Error(`charged-ieee.md: ${JSON.stringify(diagnostics, null, 2)}`);
mkdirSync(join(OUT, 'api/links'), { recursive: true });
writeFileSync(
	join(OUT, 'api/links/charged-ieee'),
	JSON.stringify({ stored: sample.toStored(), images: {} })
);
forward('charged-ieee', '/#d=charged-ieee', {
	title: 'Typst’s charged-ieee sample paper in the Quillmark playground',
	about:
		'The sample paper from Typst’s charged-ieee template, in a live editor. Download it as PDF or Word.',
	image: 'charged-ieee.png',
	alt: 'Typst’s charged-ieee sample paper in the live editor and as its finished page, beside the words: Data into Documents'
});

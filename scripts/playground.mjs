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
/** The quills fetched: each repository's at one commit, by the name each is served under and its folder. */
const SOURCES = [
	{
		repo: 'birdorbs/quillmark',
		commit: '83bc74d9a5c39cf1578b74f9a19b5a20899cd68e',
		dir: 'crates/fixtures/resources/quills',
		quills: { invoice: 'invoice', paper: 'ieee_paper' }
	},
	{
		repo: 'birdorbs/quillmark-gallery',
		commit: '84a45db0df7872d80065606e4acc67beeb0fa656',
		dir: 'quills',
		quills: { resume: 'classic_resume' }
	}
];

const quillmark = (...args) =>
	execFileSync(process.execPath, [join(ROOT, 'packages/cli/dist/bin/quillmark.js'), ...args], {
		stdio: 'inherit'
	});

for (const { repo, commit, dir, quills } of SOURCES) {
	const clone = mkdtempSync(join(tmpdir(), 'playground-'));
	const git = (...args) => execFileSync('git', ['-C', clone, ...args], { stdio: 'inherit' });
	try {
		git('init', '--quiet');
		git('fetch', '--quiet', '--depth=1', `https://github.com/${repo}.git`, commit);
		git('checkout', '--quiet', 'FETCH_HEAD');
		for (const [name, folder] of Object.entries(quills)) {
			const quill = join(PLAYGROUND, 'quills', name);
			rmSync(quill, { recursive: true, force: true });
			cpSync(join(clone, dir, folder), quill, { recursive: true });
			for (const version of readdirSync(quill)) {
				const at = join(quill, version, 'Quill.yaml');
				const yaml = readFileSync(at, 'utf8');
				writeFileSync(at, yaml.replace(`name: ${folder}\n`, `name: ${name}\n`));
			}
		}
	} finally {
		rmSync(clone, { recursive: true, force: true });
	}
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
const diagnostics = [...sample.warnings, ...paper.validate(sample)];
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

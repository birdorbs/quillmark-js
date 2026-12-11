<!--
  The playground shell: the host-side stylesheets and the running head every route is
  reached from. All of them are global imports, so the shared chrome reaches every route's
  markup rather than being scoped out of it. `@quillmark/svelte/preset` is the endorsed
  look, and the same import a third-party consumer makes, so the playground draws with the
  endorsed version by construction; `playground.css` sets its dials to quillmark.dev's ink
  and faces and mints the app's own rungs on top, and `chrome.css` holds the recipes that
  read both. Nothing here mounts, loads, or frees a session: the routes own that.
-->
<script lang="ts">
	import '@fontsource/dejavu-sans/latin-700.css';
	import '@fontsource-variable/inter';
	import '@fontsource-variable/newsreader/opsz.css';
	import '@fontsource-variable/newsreader/opsz-italic.css';
	import '@fontsource/jetbrains-mono/latin-400.css';
	import '@fontsource/jetbrains-mono/latin-500.css';
	import '@quillmark/svelte/preset';
	import './playground.css';
	import './chrome.css';
	import { asset, resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// The tool is a workspace, not a page: it takes the viewport less the head and scrolls
	// inside itself, at every width. A narrow viewport stacks the panes into a column that
	// scrolls where it sits, and the document still has nowhere to go.
	const fills = $derived(page.route.id === '/');
</script>

<div class={['app', { 'qm-workspace': fills }]}>
	<header class="head">
		<div class="pg-width qm-bar head-row">
			<a class="home" href={resolve('/')}>
				<img class="logo" src={asset('favicon.svg')} alt="" />
				<span class="wordmark">quillmark</span>
				<span class="tool">playground</span>
			</a>
			<nav class="nav" aria-label="Quillmark">
				<a class="nav-link" href="https://quillmark.dev/">Docs</a>
				<a class="nav-link" href="https://github.com/birdorbs/quillmark-js">GitHub</a>
			</nav>
		</div>
	</header>

	{@render children()}
</div>

<style>
	/* No box of its own on a page route: a page's bands sit in the document's flow, so the
	   sticky head sticks to the viewport rather than to a wrapper. */
	.app:not(.qm-workspace) {
		display: contents;
	}

	/* One hairline under it, no fill, as quillmark.dev's header stands over its pages. */
	.head {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--qmh-page);
		border-bottom: var(--qmh-border-width) solid var(--qmh-border);
	}

	.head-row {
		padding-block: var(--qmh-space-3);
	}

	/* The mark, the name and the tool, read as one link home and holding the head's start
	   so the nav reads off the end. */
	.home {
		display: flex;
		align-items: center;
		gap: var(--qmh-space-2);
		margin-inline-end: auto;
		color: var(--qmh-ink);
		text-decoration: none;
	}

	.logo {
		inline-size: var(--pg-logo);
		block-size: var(--pg-logo);
	}

	/* The name in the site's display face: the one run of it the playground draws. */
	.wordmark {
		font-family: var(--pg-font-display);
		font-size: var(--qmh-text-title);
		font-weight: var(--pg-weight-display);
		line-height: var(--qmh-leading-tight);
		letter-spacing: var(--pg-track-display);
	}

	.tool {
		font-size: var(--qmh-text-title);
		line-height: var(--qmh-leading-tight);
		color: var(--qmh-ink-meta);
	}

	.nav {
		display: flex;
		gap: var(--qmh-space-4);
	}

	/* Under the width that holds the name, the tool and both links on one row, the tool
	   goes rather than the links wrapping onto a second row the workspace pays for. */
	@media (max-width: 22rem) {
		.tool {
			display: none;
		}
	}

	.nav-link {
		font-size: var(--qmh-text-label);
		font-weight: var(--qmh-weight-mid);
		line-height: var(--qmh-leading-tight);
		color: var(--qmh-ink-meta);
		text-decoration: none;
		transition: color var(--qmh-duration) var(--qmh-ease-reverse);
	}

	.nav-link:hover {
		color: var(--qmh-ink);
	}
</style>

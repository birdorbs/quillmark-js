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
	import { page } from '$app/state';
	import Mark from './Mark.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// The tool is a workspace, not a page: it takes the viewport and scrolls inside itself, at
	// every width, and the document has nowhere to go.
	const fills = $derived(page.route.id === '/');
</script>

<!-- The front page is a tool and draws its own head, the mark beside its picker and its
     verbs; every other route is a page under the site's. -->
<div class={['app', { 'qm-workspace': fills }]}>
	{#if !fills}
		<header class="head">
			<div class="pg-width qm-bar head-row">
				<Mark />
				<nav class="nav" aria-label="Quillmark">
					<a class="nav-link" href="https://quillmark.dev/">Docs</a>
					<a class="nav-link" href="https://github.com/birdorbs/quillmark-js">GitHub</a>
				</nav>
			</div>
		</header>
	{/if}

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

	.nav {
		display: flex;
		margin-inline-start: auto;
		gap: var(--qmh-space-4);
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

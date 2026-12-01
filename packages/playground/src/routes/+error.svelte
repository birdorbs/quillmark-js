<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head><title>{page.status} · Quillmark playground</title></svelte:head>

<main class="pg-width error">
	<h1 class="status">{page.status}</h1>
	<p class="message">
		{page.status === 404 ? 'No page lives at this address.' : page.error?.message}
	</p>
	<a class="home" href={resolve('/')}>Open the playground</a>
</main>

<style>
	.error {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--qmh-space-3);
		padding-block: var(--qmh-space-4);
	}

	.status {
		margin: 0;
		font-size: var(--qmh-text-title);
		line-height: var(--qmh-leading-tight);
		color: var(--qmh-ink);
	}

	.message {
		margin: 0;
		color: var(--qmh-ink-meta);
	}

	.home {
		color: var(--qmh-ink);
	}
</style>

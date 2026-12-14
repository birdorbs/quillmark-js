<!--
  The site's mark, the name and the tool, read as one link home. The layout's head draws it on
  a page route and the front page's head draws it beside the picker, so the two heads carry
  one mark.
-->
<script lang="ts">
	import { asset, resolve } from '$app/paths';
</script>

<a class="home" href={resolve('/')}>
	<img class="logo" src={asset('favicon.svg')} alt="" />
	<span class="wordmark">quillmark</span>
	<span class="tool">playground</span>
</a>

<style>
	.home {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		gap: var(--qmh-space-2);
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

	/* Where the head runs short, the tool's name goes first: the mark still says whose site,
	   and the picker beside it says what is open. */
	@media (50rem <= width < 75rem) {
		.tool {
			display: none;
		}
	}

	/* Under the head's threshold the picker is the title, so the mark is the logo alone,
	   named for a screen reader. */
	@media (width < 50rem), (height < 30rem) {
		.home {
			display: grid;
			place-items: center;
			inline-size: var(--qmh-tap);
			block-size: var(--qmh-tap);
		}

		.wordmark,
		.tool {
			position: absolute;
			inline-size: 1px;
			block-size: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
</style>

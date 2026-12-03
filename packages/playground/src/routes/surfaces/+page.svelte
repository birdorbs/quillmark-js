<!--
  The surfaces wired by hand, with no workspace under them (svelte/INVARIANTS §"The
  playground"): a preview over a session opened exactly as a consumer's is, and a visual
  editor beside it. Reached by its address alone (README §Routes).

  Two documents off one quill: one the preview's session paints, one the editor holds. No
  apply loop runs here, so a shared document would let typing in the editor desynchronize
  the page beside it. The front page is where the two are wired together.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { Preview, type Landing } from '@quillmark/svelte/preview';
	import type { Document, LiveSession, Quill } from '@quillmark/wasm';
	import { loadFixtureTree } from '../fixture';

	type Status = { phase: 'loading' } | { phase: 'error'; message: string } | { phase: 'ready' };
	type VisualEditorComponent = typeof import('@quillmark/svelte').VisualEditor;

	let status = $state<Status>({ phase: 'loading' });
	let VisualEditor = $state<VisualEditorComponent | undefined>();
	let session = $state<LiveSession | undefined>();
	let quillHandle = $state<Quill | undefined>();
	let editDoc = $state<Document | undefined>();
	let lastHit = $state<Landing | undefined>();
	let toFree: Array<{ free(): void }> = [];

	onMount(() => {
		let cancelled = false;
		(async () => {
			// Handles created so far, newest first; freed in reverse creation order on
			// unmount-during-open and on a mid-chain failure (`engine.open` throwing
			// after `quill`/`doc` already exist).
			const created: Array<{ free(): void }> = [];
			try {
				// Dynamic: the WASM binary and VisualEditor's ProseMirror stack are the
				// route's heaviest payload and nothing before paint needs them. `init`
				// instantiates the core and resolves to `Quill`, which the artifact exports
				// nowhere statically; the fixture load awaits the same memoized gate to
				// materialize its quill.
				const [{ Engine }, surfaces] = await Promise.all([
					import('@quillmark/wasm'),
					import('@quillmark/svelte')
				]);
				const { Quill } = await surfaces.init();
				const quill = Quill.fromTree(await loadFixtureTree());
				created.unshift(quill);
				// The quill's example, filled where a seed is blank; the seed where it ships none.
				const open = (): Document => quill.exampleDocument() ?? quill.seedDocument();
				const previewDoc = open();
				created.unshift(previewDoc);
				const engine = new Engine();
				const openedSession = await engine.open(quill, previewDoc);
				created.unshift(openedSession);
				const doc = open();
				created.unshift(doc);
				if (cancelled) {
					for (const h of created) h.free();
					return;
				}
				toFree = created;
				VisualEditor = surfaces.VisualEditor;
				session = openedSession;
				quillHandle = quill;
				editDoc = doc;
				status = { phase: 'ready' };
			} catch (e) {
				for (const h of created) h.free();
				if (!cancelled)
					status = { phase: 'error', message: e instanceof Error ? e.message : String(e) };
			}
		})();
		return () => {
			cancelled = true;
			for (const h of toFree) h.free();
			toFree = [];
			VisualEditor = undefined;
			session = undefined;
			quillHandle = undefined;
			editDoc = undefined;
		};
	});
</script>

<svelte:head><title>Surfaces · Quillmark playground</title></svelte:head>

<main class="pg-width surfaces">
	<!-- The boundary's phase, and only while there is one: at rest the painted page says
	     the session is open. -->
	{#if status.phase === 'loading'}
		<p data-testid="status" class="qm-status phase">Opening the reference quill…</p>
	{:else if status.phase === 'error'}
		<p data-testid="status" class="qm-status qm-status-error phase">
			Error: {status.message}
		</p>
	{/if}

	<div class="split">
		<figure class="art">
			<div class="qm-frame demo-frame">
				{#if session}
					<Preview {session} margin={0} onPick={(at) => (lastHit = at)} />
				{/if}
			</div>
			<!-- The click round-trip, which a painted page alone cannot show. -->
			<figcaption class="caption">
				<span class="qm-label">Pick</span>
				<span class="qm-readout" data-testid="demo-hit">
					{lastHit
						? `${lastHit.field}${lastHit.pos == null ? '' : ` @ ${lastHit.pos}`}`
						: 'click anywhere on the page'}
				</span>
			</figcaption>
		</figure>

		<div class="art">
			<div class="qm-frame demo-frame">
				{#if VisualEditor && editDoc && quillHandle}
					<VisualEditor class="qm-pane" doc={editDoc} quill={quillHandle} />
				{/if}
			</div>
		</div>
	</div>
</main>

<style>
	.surfaces {
		display: flex;
		flex-direction: column;
		gap: var(--qmh-space-4);
		padding-block: var(--qmh-space-4) var(--qmh-space-4);
	}

	.phase {
		margin: 0;
	}

	.split {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--qmh-space-4);
		align-items: start;
	}

	/* `figure`'s margins go, since the grid places it. */
	.art {
		display: flex;
		flex-direction: column;
		gap: var(--qmh-space-2);
		margin: 0;
		min-width: 0;
	}

	/* A demo frame states a height and nothing else. The gutter, the tone and the desk
	   are the surface's own (THEMING §"Drop it in"), so a frame stating them would
	   duplicate the package. */
	.demo-frame {
		height: var(--pg-demo);
		min-width: 0;
	}

	.caption {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--qmh-space-2);
		margin: 0;
	}

	.caption .qm-readout {
		color: var(--qmh-ink-meta);
	}

	@media (width < 60rem) {
		.split {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>

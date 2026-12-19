<!--
  Spike: Form view over the converter-shaped `sample_form` quill, every box typed in place on the
  page. Reached by its address alone.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Document, LiveSession, Quill } from '@quillmark/wasm';

	type FormViewComponent = typeof import('@quillmark/svelte').FormView;

	let FormView = $state<FormViewComponent | undefined>();
	let session = $state<LiveSession | undefined>();
	let quill = $state<Quill | undefined>();
	let doc = $state<Document | undefined>();
	let error = $state<string | undefined>();
	let commits = $state(0);

	const base = `${resolve('/')}spike/`;

	/** What each spike quill opens filled with, so the page shows typed values at rest. */
	const EXAMPLES: Record<string, Record<string, unknown>> = {
		sample_form: {
			full_name: 'Ada Lovelace',
			comments: ['Prefers the analytical engine.', 'Available Mondays.'],
			agree: true
		},
		daf_1206: {
			award: 'Annual Award Program',
			category: 'Company Grade Officer',
			award_period: '1 Jan 2026 - 31 Dec 2026',
			rank_name: 'Capt Casey B. Sample',
			majcom_foa_dru: 'ACC',
			dafsc: '17D3 / Flight Commander',
			nominee_telephone: 'DSN 555-0100 / Comm (555) 555-0100',
			office_address: '99 CS/SCX, 100 Example Ave, Sample AFB, NV 89000',
			commander: 'Lt Col Jordan A. Example / DSN 555-0199 / Comm (555) 555-0199',
			specific_accomplishments:
				'LEADERSHIP AND JOB PERFORMANCE IN PRIMARY DUTY\n- Led an 8-member team that rebuilt the base network core; restored service to 2,100 users in six hours\n- Re-certified the cross-domain link ahead of schedule; well-known end-to-end checks passed first time'
		}
	};
	const faces = {
		Helvetica: `${base}form-helvetica.woff2`,
		Times: `${base}form-times.woff2`,
		Courier: `${base}form-courier.woff2`
	};

	onMount(() => {
		(async () => {
			try {
				const [{ Engine }, svelte] = await Promise.all([
					import('@quillmark/wasm'),
					import('@quillmark/svelte')
				]);
				const { Quill } = await svelte.init();
				const name = new URL(location.href).searchParams.get('quill') ?? 'sample_form';
				const files = ['Quill.yaml', 'Form.yaml', 'form.pdf'];
				const tree = new Map(
					await Promise.all(
						files.map(
							async (f) =>
								[
									f,
									new Uint8Array(await (await fetch(`${base}${name}/${f}`)).arrayBuffer())
								] as const
						)
					)
				);
				const q = Quill.fromTree(tree);
				const d = q.seedDocument();
				q.writer(d).setAll(EXAMPLES[name] ?? {});
				session = await new Engine().open(q, d);
				quill = q;
				doc = d;
				FormView = svelte.FormView;
				(window as unknown as { __form: unknown }).__form = {
					quill: q,
					doc: d,
					get session() {
						return session;
					}
				};
			} catch (e) {
				error = e instanceof Error ? e.message : String(e);
			}
		})();
	});
</script>

<svelte:head><title>Form view · Quillmark playground</title></svelte:head>

<main class="form-spike">
	{#if error}<p class="qm-status qm-status-error">Error: {error}</p>{/if}
	<div class="qm-frame pane" data-testid="form-pane">
		{#if FormView && session && quill && doc}
			<FormView {quill} {doc} {session} {faces} onCommit={() => commits++} />
		{/if}
	</div>
	<p class="qm-readout" data-testid="commits">commits: {commits}</p>
</main>

<style>
	.form-spike {
		display: flex;
		flex-direction: column;
		gap: var(--qmh-space-2);
		padding: var(--qmh-space-4);
		height: calc(100vh - 120px);
	}
	.pane {
		flex: 1;
		min-height: 0;
	}
</style>

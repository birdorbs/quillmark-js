<!--
  The page's quill and version: two axes over the quiver's catalog, which is in memory by the
  time the quiver exists (`quillNames` and `versionsOf` are sync), so this needs no loading
  state of its own. The author's page always draws it. The app does, without the
  reference, only where it keeps no documents: with a drawer, a reader chooses a form where a
  document starts, in its New.

  An axis holding one value is not a choice, so it is printed rather than offered (a
  working tree is usually one quill at one version). What stays either way is the fact,
  which quill and which version, since an author has to know what they are looking at. It
  is drawn as the app draws its form, by its title, so the author judges the head a
  reader gets; the quill's own name follows it in the meta ink beside the version, since
  that is what the author types into a link or a folder. The axes are named for a screen
  reader.

  Native selects where there is something to pick: the picker is chrome around the
  surface being judged, and a control the platform already draws is the one that
  competes with it least.
-->
<script lang="ts">
	import type { Catalog } from './quiver';

	interface Props {
		catalog: Catalog;
		picked: { name: string; version: string } | undefined;
		/** What the app calls a form: its title, else its name in words. */
		labelOf: (name: string) => string;
		/** Whether the quill's own name and version show, which only an author types. */
		refs?: boolean;
		/** Whether the document's name follows, which says a lone form's title. */
		crumb?: boolean;
		/** Inert while an open is in flight: a second pick mid-open would race it. */
		disabled: boolean;
		onPick: (name: string, version: string) => void;
	}

	let { catalog, picked, labelOf, refs = true, crumb = false, disabled, onPick }: Props = $props();

	/** Versions of the picked quill, newest first (`versionsOf`'s own order). */
	const versions = $derived(catalog.quills.find((q) => q.name === picked?.name)?.versions ?? []);

	// A quill picked from the name select takes its newest version: the version is a
	// narrowing of the name, so it cannot keep the one the previous quill was at.
	function pickName(name: string): void {
		const quill = catalog.quills.find((q) => q.name === name);
		if (quill) onPick(name, quill.versions[0]);
	}
</script>

<div class="picker">
	<!-- A `<label>` where there is a control for it to name, a `<div>` where the value is
	     printed: a label naming nothing is worse than the markup it saves. -->
	{#if catalog.quills.length > 1}
		<label class="field">
			<span class="unseen">template</span>
			<select
				class="qm-control qm-pick name"
				data-testid="pick-quill"
				{disabled}
				value={picked?.name ?? ''}
				onchange={(e) => pickName(e.currentTarget.value)}
			>
				{#each catalog.quills as quill (quill.name)}
					<option value={quill.name}>{labelOf(quill.name)}</option>
				{/each}
			</select>
		</label>
	{:else if !crumb}
		<div class="field">
			<span class="unseen">template</span>
			<span class="only name" data-testid="pick-quill">{picked ? labelOf(picked.name) : ''}</span>
		</div>
	{/if}
	{#if picked && refs}
		<span class="qm-readout ref" data-testid="pick-ref">{picked.name}</span>
	{/if}
	{#if refs && versions.length > 1}
		<label class="field">
			<span class="unseen">version</span>
			<select
				class="qm-control qm-pick version"
				data-testid="pick-version"
				{disabled}
				value={picked?.version ?? ''}
				onchange={(e) => picked && onPick(picked.name, e.currentTarget.value)}
			>
				{#each versions as version (version)}
					<option value={version}>{version}</option>
				{/each}
			</select>
		</label>
	{:else if refs}
		<div class="field">
			<span class="unseen">version</span>
			<span class="qm-readout version" data-testid="pick-version">{picked?.version ?? ''}</span>
		</div>
	{/if}
</div>

<style>
	/* It yields: a long name truncates to the room the head leaves rather than pushing the
	   verbs off the line. */
	.picker {
		display: flex;
		align-items: baseline;
		gap: var(--qmh-space);
		flex: 0 1 auto;
		min-width: 0;
	}

	.field {
		display: flex;
		align-items: baseline;
		min-width: 0;
		white-space: nowrap;
	}

	/* The quill reads as the app's form does, the head's title choice (`.qm-pick`), and the
	   version follows in the meta ink, a fact beside it. Printed rather than offered, either
	   stands at the same height and truncates the same way. */
	.only {
		display: flex;
		align-items: center;
		min-block-size: var(--qmh-control);
		min-width: 0;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.version,
	.ref {
		font-size: var(--qmh-text-label);
		font-weight: inherit;
		color: var(--qmh-ink-meta);
	}

	.ref {
		white-space: nowrap;
	}

	@media (width < 50rem), (height < 30rem) {
		.only {
			min-block-size: var(--qmh-tap);
		}

		.only.name {
			font-size: var(--qmh-text-title);
			font-weight: var(--qmh-weight-strong);
		}
	}

	/* Named for a screen reader and drawn for nobody. */
	.unseen {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>

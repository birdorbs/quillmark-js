<!--
  Studio's quill and version: two axes over the quiver's catalog, which is in memory by the
  time the quiver exists (`quillNames` and `versionsOf` are sync), so this needs no loading
  state of its own. The app has none: a reader chooses a form where a document starts, in
  the drawer's New.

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
		/** Inert while an open is in flight: a second pick mid-open would race it. */
		disabled: boolean;
		onPick: (name: string, version: string) => void;
	}

	let { catalog, picked, labelOf, disabled, onPick }: Props = $props();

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
			<span class="unseen">quill</span>
			<select
				class="qm-control name"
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
	{:else}
		<div class="field">
			<span class="unseen">quill</span>
			<span class="only name" data-testid="pick-quill">{picked ? labelOf(picked.name) : ''}</span>
		</div>
	{/if}
	{#if picked}
		<span class="qm-readout ref" data-testid="pick-ref">{picked.name}</span>
	{/if}
	{#if versions.length > 1}
		<label class="field">
			<span class="unseen">version</span>
			<select
				class="qm-control version"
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
	{:else}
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
		align-items: center;
		gap: var(--qmh-space);
		flex: 0 1 auto;
		min-width: 0;
	}

	.field {
		display: flex;
		align-items: center;
		min-width: 0;
		white-space: nowrap;
	}

	/* The quill reads as the app's form does: the page's face at the reading size, unboxed
	   until the pointer finds it. The version follows in the meta ink, a fact beside it. */
	select,
	.only {
		min-block-size: var(--st-control);
		min-width: 0;
		max-width: 100%;
		text-overflow: ellipsis;
	}

	select {
		field-sizing: content;
		width: auto;
		border-color: transparent;
		background: transparent;
	}

	select:hover {
		background: var(--qmh-surface-hover);
	}

	.name {
		font-size: var(--qmh-text);
		font-weight: var(--qmh-weight-mid);
	}

	.only {
		display: flex;
		align-items: center;
		overflow: hidden;
	}

	.version,
	.ref {
		color: var(--qmh-ink-meta);
	}

	.ref {
		white-space: nowrap;
	}

	/* Narrow, the quill is the head's title: the title rung, at the touch floor. */
	@media (width < 50rem), (height < 30rem) {
		select,
		.only {
			min-block-size: var(--qmh-tap);
		}

		.name {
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

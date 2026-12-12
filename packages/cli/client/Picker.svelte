<!--
  Which quill and which version of it: two axes over the quiver's catalog, which is in memory
  by the time the quiver exists (`quillNames` and `versionsOf` are sync), so this needs no
  loading state of its own. The site's name is the head's, beside it.

  An axis holding one value is not a choice, so it is printed rather than offered (a
  working tree is usually one quill at one version). What stays either way is the fact,
  which quill and which version, since an author has to know what they are looking at.

  The public app names a quill by its title, `main.title`, else its description, and prints
  no version where there is one; an author sees names and versions, since they are what the
  author edits. The value under either is the name, which `?quill=` links carry.

  Native selects where there is something to pick: the picker is chrome around the
  surface being judged, and a control the platform already draws is the one that
  competes with it least.
-->
<script lang="ts">
	import type { Catalog } from './quiver';

	interface Props {
		catalog: Catalog;
		picked: { name: string; version: string } | undefined;
		/** Inert while an open is in flight: a second pick mid-open would race it. */
		disabled: boolean;
		onPick: (name: string, version: string) => void;
		/** The author's controls: names and every version, rather than labels. */
		author: boolean;
	}

	let { catalog, picked, disabled, onPick, author }: Props = $props();

	const labelOf = (name: string | undefined): string => {
		if (name === undefined) return '';
		if (author) return name;
		const quill = catalog.quills.find((q) => q.name === name);
		return quill?.title ?? quill?.description ?? name;
	};

	/** Versions of the picked quill, newest first (`versionsOf`'s own order). */
	const versions = $derived(catalog.quills.find((q) => q.name === picked?.name)?.versions ?? []);

	// A quill picked from the name select takes its newest version: the version is a
	// narrowing of the name, so it cannot keep the one the previous quill was at.
	function pickName(name: string): void {
		const quill = catalog.quills.find((q) => q.name === name);
		if (quill) onPick(name, quill.versions[0]);
	}
</script>

<div class={['picker', { public: !author }]}>
	<!-- A `<label>` where there is a control for it to name, a `<div>` where the value is
	     printed: a label naming nothing is worse than the markup it saves. The public app
	     names the control for a screen reader alone, since the head already says what the
	     page is for. -->
	{#if catalog.quills.length > 1}
		<label class="field">
			<span class={['qm-label', { unseen: !author }]}>{author ? 'quill' : 'form'}</span>
			<select
				class="qm-control"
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
			{#if author}<span class="qm-label">quill</span>{/if}
			<span class="qm-readout only" data-testid="pick-quill">{labelOf(picked?.name)}</span>
		</div>
	{/if}
	{#if versions.length > 1}
		<label class="field">
			<span class="qm-label">version</span>
			<select
				class="qm-control"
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
	{:else if author}
		<div class="field">
			<span class="qm-label">version</span>
			<span class="qm-readout" data-testid="pick-version">{picked?.version ?? ''}</span>
		</div>
	{/if}
</div>

<style>
	/* Sized by the head rather than by the sentence: a basis of its max-content would be
	   the sentence's whole length, which is wider than any head and puts the picker on a
	   line of its own, then the sentence on another. From nothing, it takes what the
	   head's other parts leave and goes to its own line only when that is narrower than
	   its controls. */
	.picker {
		flex: 1 1 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--qmh-space) var(--qmh-space-2);
		min-width: min-content;
	}

	/* Label and value on one line: the label is the value's name, not a heading over
	   it, and a head band has one line to spend. */
	.field {
		display: flex;
		align-items: center;
		gap: var(--qmh-space);
		white-space: nowrap;
	}

	/* The public app's one choice reads as what the page is about: the page's face at the
	   reading size, unboxed until the pointer finds it, so it sits in the head as the
	   form's name rather than as a field. It yields: a long title truncates to the room
	   the head leaves rather than pushing the verbs off the line. */
	.public,
	.public .field {
		min-width: 0;
		flex: 0 1 auto;
	}

	.public select,
	.public .only {
		font-size: var(--qmh-text);
		font-weight: var(--qmh-weight-mid);
		min-width: 0;
		min-block-size: var(--st-control);
		width: auto;
		max-width: 100%;
		text-overflow: ellipsis;
	}

	.public select {
		field-sizing: content;
		border-color: transparent;
		background: transparent;
	}

	.public select:hover {
		background: var(--qmh-surface-hover);
	}

	.public .only {
		display: flex;
		align-items: center;
		overflow: hidden;
		white-space: nowrap;
	}

	select {
		min-block-size: var(--st-control);
	}

	/* Narrow, the picker is the head's title: the title rung, at the touch floor, and the
	   author's labels go to the screen reader, since the values say what they are. */
	@media (width < 50rem), (height < 30rem) {
		.picker {
			flex-wrap: nowrap;
			min-width: 0;
		}

		.field {
			min-width: 0;
		}

		.qm-label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}

		select,
		.public select,
		.public .only {
			min-block-size: var(--qmh-tap);
		}

		.public select,
		.public .only {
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

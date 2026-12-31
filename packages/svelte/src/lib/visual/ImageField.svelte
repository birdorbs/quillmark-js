<!--
 An `image` field: the picture a writer supplies and its alt text, stored as `{src, alt}`
 where `src` is the attachment key the host's store answers.

 With a store, the field draws the picture under its key, a button takes a PNG or JPEG
 into the store and commits its key, keeping the alt text, and another removes the
 field. A picture the store refuses is reported through the editor's `onError` and commits nothing.
 The alt input commits on `change`: an alt is a description, never a document state
 per keystroke, and an emptied one is dropped from the value. Without a store, image
 authoring is off: the field shows the key it holds, read only.

 A bare string reads as its `src`, as the boundary reads one; the first commit writes the
 object.
-->
<script lang="ts">
	import './controls.css';
	import { IMAGE_TYPES, imageUrl } from '../core/codec/index.js';
	import { keep, reportUnkept } from '../core/codec/images.js';
	import { attachmentErrors, attachments } from './attachments.js';
	import { wording } from './strings.js';

	interface Props {
		value: unknown;
		/** `<label for>` target: the label names the alt input, the field's one text box. */
		id?: string;
		/** The parked `description` (FieldLabel): announced after the name. */
		describedBy?: string;
		onCommit: (v: { src: string; alt?: string } | undefined) => void;
	}
	let { value, id, describedBy, onCommit }: Props = $props();

	const t = wording();
	const store = attachments();
	const onError = attachmentErrors();

	const src = $derived(
		typeof value === 'string'
			? value
			: typeof (value as { src?: unknown } | undefined)?.src === 'string'
				? (value as { src: string }).src
				: ''
	);
	const alt = $derived(
		typeof (value as { alt?: unknown } | undefined)?.alt === 'string'
			? (value as { alt: string }).alt
			: ''
	);

	let url: string | undefined = $state();
	let drawn = $state(false);
	$effect(() => {
		const key = src;
		url = undefined;
		drawn = false;
		if (!store || !key) return;
		let live = true;
		let made: string | undefined;
		void imageUrl(store, key).then((u) => {
			made = u;
			if (!live) {
				if (u) URL.revokeObjectURL(u);
				return;
			}
			url = u;
			drawn = true;
		});
		return () => {
			live = false;
			if (made) URL.revokeObjectURL(made);
		};
	});

	let fileEl: HTMLInputElement | undefined = $state();
	let altEl: HTMLInputElement | undefined = $state();

	/** Take the caret: what a parent placing focus on this control calls. */
	export function focus(): void {
		(altEl ?? fileEl)?.focus();
	}

	const commit = (next: { src: string; alt: string }) =>
		onCommit(next.alt ? { src: next.src, alt: next.alt } : { src: next.src });

	async function chosen(e: Event & { currentTarget: HTMLInputElement }): Promise<void> {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file || !store) return;
		let key: string;
		try {
			key = await keep(store, file);
		} catch (cause) {
			return reportUnkept(onError, cause);
		}
		commit({ src: key, alt });
	}
</script>

{#if store}
	<div class="qm-image-field">
		{#if src}
			<div class="qm-image-frame">
				{#if url}
					<img src={url} {alt} />
				{:else if drawn}
					<span class="qm-image-note">{t.strings.imageMissing}</span>
				{/if}
			</div>
		{/if}
		<div class="qm-image-actions">
			<input
				bind:this={fileEl}
				class="qm-image-file"
				type="file"
				tabindex="-1"
				accept={IMAGE_TYPES.join(',')}
				aria-label={src ? t.strings.imageReplace : t.strings.imageChoose}
				onchange={chosen}
			/>
			<button
				type="button"
				class="qm-chip qm-tap-floor qm-focus-ring"
				aria-label={src ? undefined : t.strings.imageChoose}
				onclick={() => fileEl?.click()}
			>
				{src ? t.strings.imageReplace : `+ ${t.strings.imageChoose}`}
			</button>
			{#if src}
				<button
					type="button"
					class="qm-chip qm-tap-floor qm-focus-ring"
					onclick={() => onCommit(undefined)}
				>
					{t.strings.imageRemove}
				</button>
			{/if}
		</div>
		{#if src}
			<input
				bind:this={altEl}
				class="qm-input qm-focus-ring"
				type="text"
				value={alt}
				{id}
				placeholder={t.strings.imageAlt}
				aria-describedby={describedBy}
				onchange={(e) => commit({ src, alt: e.currentTarget.value.trim() })}
			/>
		{/if}
	</div>
{:else}
	<input
		class="qm-image-key qm-focus-ring"
		type="text"
		value={src}
		{id}
		readonly
		placeholder={t.strings.imageOff}
		aria-describedby={describedBy}
	/>
{/if}

<style>
	.qm-image-field {
		display: grid;
		gap: var(--_qm-space);
		justify-items: start;
	}
	.qm-image-frame img {
		display: block;
		max-inline-size: 100%;
		max-block-size: calc(var(--_qm-tap-min) * 4);
		border-radius: var(--_qm-radius-inner);
	}
	.qm-image-note {
		color: var(--_qm-ink-label);
	}
	/* A key nobody types here: words on the page's own tone, in no box. */
	.qm-image-key {
		width: 100%;
		box-sizing: border-box;
		padding: 0;
		border: 0;
		border-radius: var(--_qm-radius-inner);
		background: none;
		font: inherit;
		font-size: var(--_qm-text-body);
		line-height: var(--_qm-leading-body);
		color: var(--_qm-ink);
	}
	.qm-image-key::placeholder {
		color: var(--_qm-ink-label);
	}
	.qm-image-actions {
		display: flex;
		gap: var(--_qm-space);
	}
	/* Words on the field's own edge, at a box's gap under the label (`.qm-tap-floor`). */
	.qm-image-actions .qm-chip {
		padding: 0;
		font-weight: var(--_qm-weight-mid);
		line-height: var(--_qm-leading-tight);
	}
	.qm-image-actions {
		gap: var(--_qm-space-3);
	}
	.qm-image-file {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>

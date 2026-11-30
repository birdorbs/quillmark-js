<!--
  Moving a document made on an earlier form onto the latest one (INVARIANTS §"Retired pins"). The
  move re-conforms the document against a schema that may not take all of it, so it is
  never made without the document's markdown offered first, in the same place as the press
  that makes it.
-->
<script lang="ts">
	import type { AppStrings } from './strings';

	interface Props {
		strings: AppStrings;
		onDownload: () => void;
		onUpdate: () => void;
		onClose: () => void;
	}

	let { strings, onDownload, onUpdate, onClose }: Props = $props();
</script>

<dialog
	{@attach (dialog) => dialog.showModal()}
	class="ask"
	aria-label={strings.updateToLatest}
	onclose={onClose}
>
	<form method="dialog" class="plate">
		<h2 class="qm-label">{strings.updateToLatest}</h2>
		<p>{strings.updateExplained}</p>
		<div class="qm-bar actions">
			<button class="qm-control" type="button" data-testid="keep-copy" onclick={onDownload}
				>{strings.downloadMarkdown}</button
			>
			<button class="qm-control" value="cancel">{strings.cancel}</button>
			<button class="qm-app-primary" type="button" data-testid="update" onclick={onUpdate}
				>{strings.update}</button
			>
		</div>
	</form>
</dialog>

<style>
	.ask {
		padding: 0;
		max-width: min(var(--qmh-measure), 100% - var(--qmh-space-4) * 2);
		color: var(--qmh-ink);
		background: var(--qmh-surface);
		border: var(--qmh-border-width) solid var(--qmh-border);
		border-radius: var(--qmh-radius);
	}

	.ask::backdrop {
		background: var(--qmh-scrim);
	}

	.plate {
		display: grid;
		gap: var(--qmh-space-3);
		margin: 0;
		padding: var(--qmh-space-4);
	}

	.plate p {
		margin: 0;
	}

	.actions {
		justify-content: end;
	}
</style>

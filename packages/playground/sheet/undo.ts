// The step back from a Reset, which the shipped editor does not hold: a field's own history does
// not reach a value its parent removed. The word stands where Reset stood, so it is under the same
// thumb and never behind a phone's keyboard, until the next edit.
import type { Addr, Document, Quill } from '@quillmark/wasm';

interface Host {
	readonly doc: Document;
	readonly quill: Quill;
	/** Has the editor read a field the host wrote. */
	readonly wrote: (path: string) => void;
}
interface Step {
	path: string;
	addr: { card?: number; field: string };
	stored: unknown;
	button: HTMLButtonElement;
	at: number;
}

/** A second tap of a double tap on Reset lands on the word that replaced it. */
const SETTLE_MS = 500;

function addrOf(path: string): Step['addr'] | undefined {
	const [, card, field] = /^(?:main|cards\.[^[]+\[(\d+)\])\.([^.[\]]+)$/.exec(path) ?? [];
	if (!field || field === 'body') return;
	return card === undefined ? { field } : { card: Number(card), field };
}

export function undoReset(pane: HTMLElement, host: Host) {
	let row: Element | undefined;
	let before: Document | undefined;
	let step: Step | undefined;

	const said = document.createElement('div');
	said.className = 'said';
	said.role = 'status';
	pane.append(said);

	function drop(): void {
		step?.button.remove();
		step = undefined;
		said.textContent = '';
	}
	function take(): void {
		if (!step) return;
		const { path, addr, stored, button } = step;
		const field = button.closest('.qm-field');
		drop();
		const writer = host.quill.writer(host.doc);
		if (addr.card === undefined) writer.set(addr.field, stored);
		else writer.card(addr.card).set(addr.field, stored);
		host.wrote(path);
		said.textContent = `${field?.querySelector('.qm-field-label')?.textContent?.trim()} restored`;
	}
	function offer(path: string): void {
		const addr = addrOf(path);
		const stored = addr && before?.getStored(addr as Addr);
		const name = row?.querySelector('.qm-field-label')?.textContent?.trim();
		if (!addr || !row?.isConnected || stored === undefined) return;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'undo-reset';
		button.textContent = 'Undo';
		button.ariaLabel = `Undo reset, ${name}`;
		// The focus stays in the field, and a phone's keyboard with it.
		button.addEventListener('mousedown', (event) => event.preventDefault());
		button.addEventListener('click', () => {
			if (step && performance.now() - step.at > SETTLE_MS) take();
		});
		row.append(button);
		step = { path, addr, stored, button, at: performance.now() };
		said.textContent = `${name} reset. Undo is available.`;
	}

	const press = (event: MouseEvent) => {
		const reset = (event.target as Element).closest('.qm-field-reset');
		if (!reset) return;
		drop();
		row = reset.parentElement!;
		before = host.doc.clone();
		// Reset writes within its own click, so what it did is known by the next task.
		setTimeout(() => {
			before?.free();
			before = undefined;
		});
	};
	const key = (event: KeyboardEvent) => {
		if (!step || event.key.toLowerCase() !== 'z' || event.shiftKey || event.altKey) return;
		if (!(event.metaKey || event.ctrlKey)) return;
		event.preventDefault();
		event.stopPropagation();
		take();
	};
	pane.addEventListener('click', press, true);
	pane.addEventListener('keydown', key, true);
	return {
		/** Every edit the editor reports: a Reset's own offers its undo, any other ends it. */
		changed(path: string | undefined): void {
			drop();
			if (before && path) offer(path);
		},
		stop(): void {
			drop();
			said.remove();
			pane.removeEventListener('click', press, true);
			pane.removeEventListener('keydown', key, true);
		}
	};
}

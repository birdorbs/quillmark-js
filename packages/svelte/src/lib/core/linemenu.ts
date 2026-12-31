// The menu a table's handle opens on its row or column, in a text and on the form alike: one
// surface, built without a framework since the table in a text is.
//
// The focus stays where it was, so the caret, the line held and a phone's keyboard do. While the
// menu is up the arrows, Enter and Escape are its own; any other key shuts it and goes on to
// whatever holds the focus. So does a press outside, short of the handle's own, which is the
// handle's to answer.
import { spacePx } from './rungs.js';
import './linemenu.css';

export interface LineMenuItem {
	label: string;
	run: () => void;
	/** A setting the item turns on or off, and which it is. */
	checked?: boolean;
}
/** One of a row of glyphs over the items: a setting of which one holds. */
export interface LineMenuOption {
	label: string;
	glyph: SVGElement;
	pressed: boolean;
	run: () => void;
}
export interface LineMenu {
	close(): void;
}

const CHECK = 'M20 6 9 17l-5-5';

export function openLineMenu(menu: {
	/** The handle that opened it. */
	trigger: HTMLElement;
	/** What the menu is about, for a reader who does not see the line it stands by. */
	label: string;
	/** The line's box, or its first cell's, which the menu stands under, or over where there is
	 *  no room. */
	beside: () => Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
	options?: LineMenuOption[];
	items: LineMenuItem[];
	closed?: () => void;
}): LineMenu {
	const { trigger } = menu;
	const doc = trigger.ownerDocument;
	const view = doc.defaultView;
	// Nothing outside an open dialog is drawn over it.
	const host =
		trigger.closest<HTMLElement>('dialog[open]') ??
		trigger.closest<HTMLElement>('[data-qm-root]') ??
		doc.body;
	const surface = doc.createElement('div');
	surface.className = 'qm-line-menu';
	surface.setAttribute('role', 'group');
	surface.setAttribute('aria-label', menu.label);
	surface.addEventListener('mousedown', (e) => e.preventDefault());

	let open = true;
	function close(): void {
		if (!open) return;
		open = false;
		surface.remove();
		trigger.removeAttribute('aria-expanded');
		doc.removeEventListener('pointerdown', press, true);
		doc.removeEventListener('keydown', key, true);
		doc.removeEventListener('scroll', place, true);
		view?.removeEventListener('resize', place);
		view?.visualViewport?.removeEventListener('resize', place);
		menu.closed?.();
	}
	function button(className: string, run: () => void): HTMLButtonElement {
		const el = doc.createElement('button');
		el.type = 'button';
		el.tabIndex = -1;
		el.className = className;
		el.addEventListener('click', () => {
			close();
			run();
		});
		return el;
	}

	if (menu.options?.length) {
		const row = doc.createElement('div');
		row.className = 'qm-line-menu-options';
		for (const option of menu.options) {
			const el = button('qm-line-menu-option', option.run);
			el.setAttribute('aria-label', option.label);
			el.setAttribute('data-qm-tip', option.label);
			el.setAttribute('aria-pressed', String(option.pressed));
			el.appendChild(option.glyph);
			row.appendChild(el);
		}
		surface.appendChild(row);
	}
	const items = menu.items.map((item) => {
		const el = button('qm-line-menu-item', item.run);
		el.textContent = item.label;
		if (item.checked !== undefined) {
			el.setAttribute('aria-pressed', String(item.checked));
			if (item.checked) el.appendChild(glyph(doc, [CHECK]));
		}
		el.addEventListener('pointermove', () => point(el));
		el.addEventListener('pointerleave', () => point(undefined));
		surface.appendChild(el);
		return el;
	});

	let at: HTMLButtonElement | undefined;
	function point(el: HTMLButtonElement | undefined): void {
		at?.removeAttribute('data-highlighted');
		at = el;
		at?.setAttribute('data-highlighted', '');
	}
	function key(e: KeyboardEvent): void {
		if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
		const bare = !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
		const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
		if (bare && by) {
			const from = at ? items.indexOf(at) : by > 0 ? -1 : 0;
			point(items[(from + by + items.length) % items.length]);
		} else if (bare && e.key === 'Enter' && at) at.click();
		else {
			close();
			if (e.key !== 'Escape') return;
		}
		e.preventDefault();
		e.stopPropagation();
	}
	function press(e: Event): void {
		if (e.target instanceof Node && (surface.contains(e.target) || trigger.contains(e.target)))
			return;
		close();
	}
	/** Under the line, or over it where the window, less a phone's keyboard, has no room. */
	function place(): void {
		if (!trigger.isConnected) return close();
		const line = menu.beside();
		const frame = host.getBoundingClientRect();
		const origin = surface.offsetParent ?? host;
		const from = origin.getBoundingClientRect();
		const port = view?.visualViewport;
		const top = Math.max(frame.top, port?.offsetTop ?? 0);
		const bottom = Math.min(
			frame.bottom,
			port ? port.offsetTop + port.height : (view?.innerHeight ?? frame.bottom)
		);
		const gap = spacePx(host) ?? 0;
		const w = surface.offsetWidth;
		const h = surface.offsetHeight;
		const under = line.bottom + gap;
		const over = line.top - gap - h;
		const y = under + h <= bottom || over < top ? Math.min(under, bottom - h) : over;
		const left = Math.max(frame.left, 0) + gap;
		const right = Math.min(frame.right, view?.innerWidth ?? frame.right) - gap - w;
		const start = getComputedStyle(trigger).direction === 'rtl' ? line.right - w : line.left;
		const x = Math.max(left, Math.min(start, right));
		surface.style.left = `${x - from.left - origin.clientLeft + origin.scrollLeft}px`;
		surface.style.top = `${Math.max(y, top) - from.top - origin.clientTop + origin.scrollTop}px`;
	}

	host.appendChild(surface);
	trigger.setAttribute('aria-expanded', 'true');
	place();
	doc.addEventListener('pointerdown', press, true);
	doc.addEventListener('keydown', key, true);
	doc.addEventListener('scroll', place, { capture: true, passive: true });
	view?.addEventListener('resize', place);
	view?.visualViewport?.addEventListener('resize', place);
	return { close };
}

/** A glyph on the icon set's frame, from its path data. */
function glyph(doc: Document, paths: string[]): SVGElement {
	const ns = 'http://www.w3.org/2000/svg';
	const el = doc.createElementNS(ns, 'svg');
	el.setAttribute('viewBox', '0 0 24 24');
	el.setAttribute('aria-hidden', 'true');
	for (const d of paths) {
		const path = doc.createElementNS(ns, 'path');
		path.setAttribute('d', d);
		el.appendChild(path);
	}
	return el;
}

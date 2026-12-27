// A card's header held at the top of its pane (`Card.svelte`). A platform that could say so in
// CSS (`scroll-state()`) is one engine of three, so an observer says it here.
import type { Attachment } from 'svelte/attachments';

/**
 * Mark `header` `data-stuck` while its pane's top edge holds it, and keep the page under it
 * where it stands: held, a title draws one line of however many it wraps to, and the height it
 * gives up comes back as margin, so nothing below moves as it is caught or let go.
 *
 * A caret in the title opens it whole under the same mark, which takes the height back up, so
 * the margin is read off the header each time either changes.
 */
export const stuckHeader: Attachment<HTMLElement> = (header) => {
	const pane = header.closest<HTMLElement>('.qm-pane');
	if (!pane || typeof IntersectionObserver === 'undefined') return;
	const own = parseFloat(getComputedStyle(header).marginBlockEnd) || 0;
	let rest = 0;
	const settle = (): void => {
		header.style.marginBlockEnd =
			'stuck' in header.dataset ? `${own + rest - header.offsetHeight}px` : '';
	};
	// A sticky box caught at the edge overlaps the line a pixel inside it, where one at rest
	// under it never does; a box cut by the pane's foot is told apart by its top. Held, it is let
	// go only by coming back down: the box it is held in is shorter, so its card leaves the edge
	// with it sooner than at rest, and releasing it there would bring it back over the edge.
	const observer = new IntersectionObserver(
		([entry]) => {
			const { rootBounds, boundingClientRect: at, isIntersecting } = entry;
			const was = 'stuck' in header.dataset;
			const held = (isIntersecting || was) && !!rootBounds && at.top < rootBounds.top;
			if (held === was) return;
			if (held) {
				rest = header.offsetHeight;
				header.dataset.stuck = '';
			} else delete header.dataset.stuck;
			settle();
		},
		{ root: pane, rootMargin: '-1px 0px 0px 0px', threshold: [0, 1] }
	);
	observer.observe(header);
	header.addEventListener('focusin', settle);
	header.addEventListener('focusout', settle);
	return () => {
		observer.disconnect();
		header.removeEventListener('focusin', settle);
		header.removeEventListener('focusout', settle);
	};
};

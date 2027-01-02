<!--
 A `date` or `datetime` field → a styled segmented date field on bits-ui. The
 stored value is a string, `YYYY-MM-DD` or `today`; a cleared control commits as its
 last segment empties, the blank `""` over a `default:`, which stays blank, and `undefined`
 (the unset rung) where nothing is declared, the parent removing the field. The value-object a date field lowers to is a render-time
 concern: the editor only sees the stored string.

 `today` is the render date rather than a written one (quillmark `docs/quills/quill-yaml-reference.md` §"Dated by the render"), so its
 digits take the default rung: they print, and nothing wrote them. The digits are
 the local date, which is what `resolve` and a session opened without a date both
 render. The Today toggle writes `today`, and pressed, writes those digits; `T` in a
 segment writes `today` too. An edit to a segment writes a whole date, the other
 segments the render date's. Pressed off, the toggle gives back the date it was pressed over, where there was one. A `default: today` presses the toggle at the default
 rung while the field is unset.

 Styled rather than a native `<input type="date">`: that control's calendar popup
 is UA-owned and reaches no dial. `DateField` (segments, no
 calendar) rather than `DatePicker`: the segments are the entry affordance, and a
 calendar is a second surface this field does not need.

 A `datetime` is the same control with the time's segments after the date's, to the
 minute. It stores `YYYY-MM-DDThh:mm`, and `:ss` after it where the stored value
 carried seconds, which no segment shows and an edit keeps. `today` is no value of its
 type, so it draws no toggle and takes no `T`. The value is whole only with every
 segment filled, the time's too, so a date typed into an empty field with no time is, on leaving, handed
 up for the writer to refuse, as a day its month lacks is, and its digits stand. Over a stored value it is
 put back as any half-typed date is.

 The boundary is a string, and the local is too. The primitive speaks
 `CalendarDate`, or `CalendarDateTime` for a `datetime`; the document speaks
 `YYYY-MM-DD` and `YYYY-MM-DDThh:mm`. Neither carries a zone, so the round-trip is
 lossless and no local-midnight shift can occur: the hazard that makes
 `new Date('2026-07-25')` the wrong tool here. Authored values are data, not input:
 the parse throws on anything malformed, so a bad string degrades to an empty field
 rather than taking the editor down with it.

 The local is a `$derived`, which compares by identity, so it holds the string, not
 the parsed value: a fresh `CalendarDate` is never `===` the last one, so the
 re-derivation each commit causes would re-render all seven segments.

 The ghost is the default's digits, not a format hint. An unset field
 carrying a `default:` prints the default's digits in the segments at the default
 rung (theme.css), instead of the primitive's `mm`/`dd`/`yyyy` hints, which say
 "empty" where the rung says "will render 2026-01-01". At rest the ghost is painted
 in the segment snippet, over an unset primitive: a default held as its value reads
 as filled to every path that reads the primitive (`areAllSegmentsFilled`,
 Backspace, the hidden input), and whether it stands as the value is the field's to
 say only once the user enters it. `placeholder`
 (the `DateValue` the segments count from, never one they display) carries the
 default too, so arrowing an empty segment starts at the render's date rather than
 today's.

 Entering an unset field seats the default as the primitive's value, still at the
 default rung, so an edit to one segment commits a whole date with the others the
 default's. Leaving without an edit unseats it, and nothing is written.

 A segment edit that leaves a segment empty empties the primitive's value, which is
 held rather than committed while the focus stays inside: the first Backspace through
 a date writes nothing unset, and the empty segment shows its hint, not the default's
 digits beside the ones still standing. The keystroke that empties the last segment
 writes the blank at once, so the render follows the clear without waiting on the
 focus. Leaving with a segment filled puts the stored date back; a field storing no
 date puts its segments back by remounting the primitive, which re-reads an unchanged
 empty value as nothing to sync.

 A year is typed a digit at a time, and the primitive reads each as a whole year: `1`,
 `19`, `199` on the way to `1999`. A year under four digits is held as an emptied value
 is, so the document never dates itself to year 1 between keystrokes. One of one or two digits
 is a year of this century once the focus is off its segment, and is drawn and written whole;
 leaving on three puts the stored date back.

 A day is kept as typed. The primitive holds a day inside the month: a `3` typed in February
 moves on and the `1` of a `31` lands in the year, April's `31` is a `1`, and a month or a year typed after the day cuts the day to it. So a day past the month is the field's own (`typedDay`),
 drawn over whatever day the primitive holds, until a month and a year that have it make a
 date of it, as 29 February waits on its year. Leaving with no such date puts back the value
 the focus found, then hands the text up for the writer to refuse: its message draws, and the
 digits stand to be mended (`refused`), at full ink over a default. A value another writer
 stores meanwhile drops the typed day and is the one put back.

 A paste fills the whole field from a date in the forms `readDate` takes, and one it cannot read
 leaves the field as it was. A time pasted with the date is a `datetime`'s to keep and a `date`'s to
 drop; one in a zone, which the stored value has no place for, a `datetime` does not take.

 The field is one Tab stop. The primitive
 makes every segment a stop, so each is drawn through its `child` snippet, which is where
 a `tabindex` outranks the primitive's own: the stop is the segment the focus is on, the
 first while the focus is elsewhere, and Tab from any of them leaves the field. The
 arrows walk the segments, the primitive's own keys, and one step past the last onto the
 Today toggle and back, so the toggle is out of the tab order and still under the keys.
-->
<script lang="ts">
	import { flushSync, tick, untrack } from 'svelte';
	import { DateField as BitsDateField } from 'bits-ui';
	import {
		getLocalTimeZone,
		parseDate,
		parseDateTime,
		toCalendarDateTime,
		today,
		type DateValue
	} from '@internationalized/date';
	import { readDate, wholeYear } from '../core/date.js';
	import Icon from './icons/Icon.svelte';
	import { wording } from './strings.js';
	import { answerDraft, isRestoring } from './undo.svelte.js';
	import './controls.css';

	const t = wording();
	const TODAY = 'today';
	/** Read at each use: a session left open past midnight renders the new day. */
	const renderDate = (): DateValue => today(getLocalTimeZone());

	interface Props {
		value: string | undefined;
		/** The declared `default:` (`YYYY-MM-DD` or `today`): parsed for display only,
		 * shown while unset, never written. */
		fallback?: string;
		/** Accessible name for a field nothing else names: an object property, whose
		 * name is the field label plus the property's. A field's own date takes
		 * `labelledBy` instead. */
		label?: string;
		/** The field label's own id. `for` cannot reach this control: the segment
		 * container is not a labelable element; so the association runs the other way,
		 * and the label's click comes back through {@link focus}. It lands on the
		 * container, which the primitive gives `role="group"`: the name belongs to the
		 * set of segments, and entering any of them announces it. (bits builds each
		 * segment's own `aria-labelledby` from a `DateField.Label` inside its root:
		 * unreachable from here, since the field's label is a grid child of the field,
		 * not of the control.) */
		labelledBy?: string;
		/** The parked `description` (FieldLabel): announced after the name. */
		describedBy?: string;
		/** A `datetime`: the time's segments stand after the date's, and `today` is no
		 * value of its type, so it draws no toggle and takes no `T`. */
		datetime?: boolean;
		onCommit: (v: string | undefined) => void;
	}
	let { value, fallback, label, labelledBy, describedBy, datetime, onCommit }: Props = $props();

	let wrapEl: HTMLElement | undefined = $state();
	let todayEl: HTMLButtonElement | undefined = $state();
	/** The segments that take the focus. `literal` is the separator between them: present,
	 * never focusable. */
	const segmentEls = (): HTMLElement[] => [
		...(wrapEl?.querySelectorAll<HTMLElement>('[data-segment]:not([data-segment="literal"])') ?? [])
	];
	/** Take the caret: what the label click, and a parent placing focus here, calls.
	 * The first segment, not the field: focus lives on a segment (which is why the
	 * ring is `.qm-focus-ring-within`), and the container holds none. */
	export function focus(): void {
		segmentEls()[0]?.focus();
	}
	/** The field's one Tab stop while the focus is inside: a segment by its part, or the
	 *  toggle as {@link TODAY}. Unset, the stop is the first segment. */
	let stop = $state<string | undefined>(undefined);

	/** The part of a stored string this control edits: all of a `datetime`, and the date
	 *  half of a `date`, anything past `YYYY-MM-DD` being no part of its type. */
	const span = (s: string | undefined): string | undefined => (datetime ? s : s?.slice(0, 10));
	// The parse throws on a malformed authored value: the segments stand empty and the
	// stored string draws beside them (`unread`), so the value an error names is on
	// screen.
	function toDateValue(s: string): DateValue | undefined {
		if (!s) return undefined;
		try {
			if (datetime) return parseDateTime(s);
			return s === TODAY ? renderDate() : parseDate(s);
		} catch {
			return undefined;
		}
	}
	/** A value as the document spells it. A `datetime` to the minute, its seconds
	 *  written only where it holds some. */
	const spell = (d: DateValue | undefined): string =>
		d ? (datetime ? d.toString().replace(/:00$/, '') : d.toString()) : '';

	/** A date handed up to be refused: its text, the value under it, and what the primitive is
	 *  held at meanwhile. */
	let refused = $state<{ text: string; over: string | undefined; at: string } | undefined>();
	const unread = $derived(
		value && !refused && value !== TODAY && !toDateValue(span(value)!) ? value : undefined
	);
	const fallbackDate = $derived(toDateValue(span(fallback) ?? ''));
	/** Where an empty segment counts from: the default, else, for a `datetime`, the
	 *  render date's midnight, a placeholder with a time being what stands the time's
	 *  segments. */
	const placeholder = $derived(
		fallbackDate ?? (datetime ? toCalendarDateTime(renderDate()) : undefined)
	);
	/** The default is the primitive's value: from entering an unset field until an
	 *  edit or leaving. Part of the projection, so a re-derivation keeps it. */
	let seat = $state(false);
	/** An emptied value held while the focus stays inside (see the header). Part of the
	 *  projection too, so a re-derivation restores neither the stored date nor the seat
	 *  over the segments it emptied. */
	let held = $state(false);
	/** A year still being typed stands in the segments (see the header). */
	let partial = $state(false);
	/** The first year four typed digits can spell. */
	const WHOLE_YEAR = 1000;
	/** A day its month may lack, as typed (see the header). */
	let typedDay = $state<string | undefined>(undefined);
	/** The date the primitive last reported: the month and the year of a typed day. */
	let reported: DateValue | undefined;
	/** The digit a second one would join, in the day's segment. */
	let dayKey = '';
	/** The day a month's or a year's digit was typed over. */
	let dayBefore: number | undefined;
	/** The value the focus found, or another writer's since. */
	let entered: string | undefined;
	/** The value last read, and the one last handed up. */
	let seen = untrack(() => value);
	let committed = seen;
	function commit(next: string | undefined): void {
		committed = next;
		onCommit(next);
	}
	/** Remounts the primitive when bumped (see the header). */
	let generation = $state(0);
	// Driven controlled (`value` + `onValueChange`, never `bind:`) so reconciliation
	// stays the package's.
	let local = $derived(
		refused
			? refused.at
			: held
				? ''
				: (span(value) ?? (seat && fallbackDate ? spell(fallbackDate) : ''))
	);
	const parsed = $derived(toDateValue(local));
	// The date the empty segments ghost, or undefined when there is nothing to ghost:
	// the field is unset and the default has a date form. A non-blank local that
	// fails to parse is AUTHORED-but-malformed, which the empty field states
	// honestly: the ghost would claim it unset. Held as the parsed value rather than
	// a boolean so the substitution below narrows on the one fact it needs.
	const ghost = $derived(value == null && local === '' && !held ? fallbackDate : undefined);
	const seated = $derived(value == null && seat && local !== '' && !refused);
	/** Who put `today` here, while the field follows the render date. */
	const follows = $derived(
		refused
			? undefined
			: local === TODAY
				? 'authored'
				: value == null && fallback === TODAY
					? 'default'
					: undefined
	);

	function write(next: string): void {
		typedDay = refused = replaced = undefined;
		held = false;
		partial = false;
		local = next;
		seat = false;
		commit(next);
	}
	/** The date the toggle's press replaced, which pressing it off gives back. */
	let replaced: string | undefined;
	function toggle(): void {
		if (follows) return write(replaced ?? renderDate().toString());
		const over = parsed && !refused ? local : undefined;
		write(TODAY);
		replaced = over;
	}
	function shortcut(e: KeyboardEvent): void {
		if (datetime || e.key.toLowerCase() !== 't' || e.ctrlKey || e.metaKey || e.altKey) return;
		const seg = (e.target as HTMLElement).dataset.segment;
		if (!seg || seg === 'literal') return;
		e.preventDefault();
		e.stopPropagation();
		write(TODAY);
	}

	/** A pasted date is the whole field's, wherever in it the focus is. A `datetime` pasted no time
	 *  keeps the one it stands at, and standing at none takes only text that carries its own. */
	function paste(e: ClipboardEvent): void {
		e.preventDefault();
		const text = e.clipboardData?.getData('text/plain') ?? '';
		const order = segmentEls()
			.map((el) => el.dataset.segment)
			.filter((part) => part === 'year' || part === 'month' || part === 'day');
		const read = readDate(text, order) ?? '';
		const date = toDateValue(span(read)!);
		if (!date) return;
		const { year, month, day } = date;
		const whole = datetime && !read.includes('T') ? parsed?.set({ year, month, day }) : date;
		if (whole) write(spell(whole));
	}

	const DIGIT = /^\d$/;
	const dayEl = (): HTMLElement | undefined =>
		segmentEls().find((el) => el.dataset.segment === 'day');
	/** A key of this component's own, which the primitive reads and {@link onDayKey} does not. */
	let relaying = false;
	function relay(el: HTMLElement, key: string): void {
		relaying = true;
		el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
		relaying = false;
		flushSync();
	}
	/** The keys that set the day, or the month or year it is of, ahead of the primitive's reading. */
	function onDayKey(e: KeyboardEvent): void {
		const el = e.target as HTMLElement;
		const part = el.dataset.segment;
		if (relaying || e.ctrlKey || e.metaKey || e.altKey) return;
		if ((part === 'month' || part === 'year') && DIGIT.test(e.key)) {
			const day = typedDay ?? (dayEl()?.hasAttribute('data-ghosted') ? '' : dayEl()?.textContent);
			dayBefore = Number(day) || undefined;
		}
		if (part !== 'day') return;
		const claim = () => {
			e.preventDefault();
			e.stopPropagation();
		};
		if (!DIGIT.test(e.key)) {
			dayKey = '';
			if (typedDay === undefined || !/^(Backspace|Arrow(Up|Down))$/.test(e.key)) return;
			typedDay = undefined;
			if (e.key !== 'Backspace') return;
			claim();
			flushSync();
			for (let n = 0; n < 2 && !el.hasAttribute('data-ghosted'); n++) relay(el, e.key);
			return;
		}
		const last = Number(el.getAttribute('aria-valuemax'));
		if (dayKey && Number(dayKey + e.key) > last) {
			claim();
			const day = Number(dayKey + e.key);
			typedDay = day <= 31 ? String(day) : e.key;
			dayKey = '';
			const all = segmentEls();
			all[all.indexOf(el) + 1]?.focus();
			weigh();
			return;
		}
		typedDay = undefined;
		if (dayKey || e.key !== '3' || last >= 30) {
			dayKey = dayKey ? '' : e.key;
			return;
		}
		claim();
		dayKey = typedDay = e.key;
		relay(el, '1');
	}
	/** A month or a year typed after the day has cut the day the primitive holds. */
	function keepDay(day: number | undefined): void {
		if (dayBefore && day && day < dayBefore) typedDay ??= String(dayBefore);
	}
	/** The date the typed day makes, `undefined` until its month and year have it. */
	function typedDate(): DateValue | undefined {
		if (!reported || reported.year < WHOLE_YEAR) return undefined;
		const day = Number(typedDay);
		return day <= reported.calendar.getDaysInMonth(reported) ? reported.set({ day }) : undefined;
	}
	/** Write the date the typed day makes. The primitive goes on holding its own day under it, so
	 *  the typed one stays drawn until the focus leaves. */
	function weigh(): void {
		const date = typedDate();
		if (!date) return;
		const next = spell(date);
		if (next === spell(parsed) && !refused) return;
		refused = undefined;
		held = partial = false;
		local = next;
		commit(next);
	}
	function putBack(): void {
		typedDay = refused = undefined;
		held = partial = seat = false;
		generation++;
	}
	/** The date a `datetime` stands at with its time unfinished, as the text the writer refuses. */
	function untimed(): string | undefined {
		if (!datetime || entered) return undefined;
		const typed = Object.fromEntries(
			segmentEls()
				.filter((el) => !el.hasAttribute('data-ghosted'))
				.map((el) => [el.dataset.segment, el.textContent ?? ''])
		);
		const { month, day, hour, minute } = typed;
		const year = typed.year ? wholeYear(typed.year) : 0;
		if (!month || !day || year < WHOLE_YEAR || (hour && minute)) return undefined;
		return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
	}
	/** Hand `text` up to be refused, over the value the focus found, its digits left standing. */
	function refuse(text: string): void {
		if (refused?.text === text) return;
		refused = { text, over: entered, at: local };
		seat = false;
		if (value !== entered) commit(entered);
		commit(text);
	}
	/** Leaving with a typed day drawn. */
	function leaveTyped(day: string): void {
		if (typedDate() || !reported || reported.year < WHOLE_YEAR) {
			if (refused) commit(refused.over);
			return putBack();
		}
		refuse(spell(reported).replace(/-\d\d(?=T|$)/, `-${day.padStart(2, '0')}`));
	}
	/** Another writer's value stands over what is typed here. */
	function yieldTo(next: string | undefined): void {
		entered = committed = next;
		replaced = undefined;
		reported = toDateValue(span(next) ?? '');
		dayKey = '';
		dayBefore = undefined;
		if (refused) putBack();
		else typedDay = undefined;
	}
	$effect.pre(() => {
		const next = value;
		untrack(() => {
			if (next === seen) return;
			seen = next;
			const own = refused ? next === refused.text || next === refused.over : next === committed;
			if (!own) yieldTo(next);
			if (isRestoring()) redraw();
		});
	});
	/** The primitive is on its way out, and reports the value it held as its segment loses the
	 *  focus. */
	let redrawing = false;
	/** Draw the stored value afresh, the focus staying on the segment it was on. */
	function redraw(): void {
		redrawing = true;
		const part = wrapEl?.contains(document.activeElement) ? stop : undefined;
		putBack();
		void tick().then(() => {
			redrawing = false;
			if (part === undefined) return;
			const at = segmentEls().find((el) => el.dataset.segment === part);
			(part === TODAY ? todayEl : at)?.focus();
		});
	}
	/** An entry stands in the segments that the document does not hold. */
	const drafting = (): boolean =>
		!!refused ||
		partial ||
		(typedDay !== undefined && !typedDate()) ||
		(held && value != null) ||
		(value == null && !seat && filled());
	$effect(
		() =>
			wrapEl &&
			answerDraft(wrapEl, drafting, () => {
				if (refused) commit(refused.over);
				redraw();
			})
	);

	/** Focus moving between segments is neither an entry nor a leaving. */
	const within = (e: FocusEvent): boolean => !!wrapEl?.contains(e.relatedTarget as Node | null);
	function enter(e: FocusEvent): void {
		stop = (e.target as HTMLElement).dataset.segment ?? TODAY;
		dayKey = '';
		if (!within(e)) entered = refused ? refused.over : value;
		if (!within(e) && value == null && fallbackDate) seat = true;
	}
	/** One step past the last segment is the toggle, and one step back returns. */
	function step(e: KeyboardEvent): void {
		if (!todayEl || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
		const last = segmentEls().at(-1);
		const to =
			e.key === 'ArrowRight' && e.target === last
				? todayEl
				: e.key === 'ArrowLeft' && e.target === todayEl
					? last
					: undefined;
		if (!to) return;
		e.preventDefault();
		to.focus();
	}
	const filled = (): boolean =>
		[...(wrapEl?.querySelectorAll('[data-segment]') ?? [])].some(
			(s) => s.getAttribute('data-segment') !== 'literal' && !s.hasAttribute('data-ghosted')
		);
	/** `d` in the year its segment draws. */
	function inWholeYear(d: DateValue): DateValue {
		const typed = segmentEls().find((el) => el.dataset.segment === 'year')?.textContent;
		return d.year < 100 && typed ? d.set({ year: wholeYear(typed) }) : d;
	}
	/** Every segment empty: the blank, written at once. */
	function clear(): void {
		const blank = fallbackDate ? '' : undefined;
		if (value !== blank || refused) commit(blank);
		refused = undefined;
	}
	function leave(e: FocusEvent): void {
		if (within(e)) return;
		stop = undefined;
		const dated = untimed();
		if (dated) return refuse(dated);
		if (reported && (partial || typedDay !== undefined)) reported = inWholeYear(reported);
		if (typedDay !== undefined) {
			weigh();
			return leaveTyped(typedDay);
		}
		if (partial && reported && reported.year >= WHOLE_YEAR) {
			const next = spell(reported);
			const same = next === spell(parsed) && !refused;
			putBack();
			if (same) return;
			local = next;
			return commit(next);
		}
		const seated = seat;
		seat = false;
		const emptied = held;
		held = false;
		const typing = partial;
		partial = false;
		if (emptied && !filled()) clear();
		else if (refused) {
			commit(refused.over);
			putBack();
		} else if (typing || (!value && (emptied || (!seated && filled())))) generation++;
	}
	/** The keystroke that empties the last segment, after the primitive has drawn it. */
	function settle(): void {
		if (!held) return;
		flushSync();
		if (!filled()) clear();
	}

	// What one segment prints, and which rung it takes.
	//
	// An unfilled segment is always shown-never-written, whether it prints the
	// default's digits (`default`, the rung of what prints) or the primitive's own
	// `mm`/`dd`/`yyyy` hint (`hint`, a word about the value): both state "nothing
	// authored here". Only an unfilled segment ghosts: a half-entered date
	// holds digits while the value is still undefined (one unfilled segment unsets
	// the whole field), so ghosting unconditionally would paint over, and dim, the
	// digits just typed. The segment's own text is the tell: its unfilled hint is
	// alphabetic in every locale bits ships (`mm`/`yyyy`, `аа`, `年`), a filled one
	// is digits.
	//
	// The separators are `literal` parts, never unfilled. Digits are zero-padded to
	// the segment widths the field displays. A day period holds letters filled or not,
	// so it is filled where its hour is: `hour` is the hour segment's own text, and
	// `twelve` whether the field draws a day period, and so counts its hours to twelve.
	type Rung = 'default' | 'hint' | undefined;
	function segmentText(
		part: string,
		text: string,
		hour = '',
		twelve = false
	): { text: string; ghosted: Rung } {
		const filled = /\d/.test(part === 'dayPeriod' ? hour : text);
		if (part === 'literal' || filled) return { text, ghosted: undefined };
		const { hour: hh, minute: mm, dayPeriod } = t.strings.dateTimeHint;
		const hint = { hour: hh, minute: mm, dayPeriod }[part] ?? text;
		if (!ghost) return { text: hint, ghosted: 'hint' };
		const pad = (n: number, width = 2) => String(n).padStart(width, '0');
		const clock = 'hour' in ghost ? ghost : undefined;
		switch (part) {
			case 'year':
				return { text: pad(ghost.year, 4), ghosted: 'default' };
			case 'month':
				return { text: pad(ghost.month), ghosted: 'default' };
			case 'day':
				return { text: pad(ghost.day), ghosted: 'default' };
			case 'hour':
				return clock
					? { text: pad(twelve ? ((clock.hour + 11) % 12) + 1 : clock.hour), ghosted: 'default' }
					: { text: hint, ghosted: 'hint' };
			case 'minute':
				return clock
					? { text: pad(clock.minute), ghosted: 'default' }
					: { text: hint, ghosted: 'hint' };
			case 'dayPeriod':
				return clock
					? { text: clock.hour < 12 ? 'AM' : 'PM', ghosted: 'default' }
					: { text: hint, ghosted: 'hint' };
			default:
				return { text: hint, ghosted: 'hint' };
		}
	}
</script>

<span
	class={['qm-date-wrap', { 'qm-date-long': datetime || unread }]}
	bind:this={wrapEl}
	onfocusin={enter}
	onfocusout={leave}
	onpaste={paste}
	onkeydowncapture={(e) => {
		shortcut(e);
		onDayKey(e);
	}}
>
	{#key generation}
		<BitsDateField.Root
			value={parsed}
			{placeholder}
			granularity={datetime ? 'minute' : 'day'}
			onValueChange={(d) => {
				if (redrawing) return;
				// A cleared or half-typed field yields undefined, held until the focus
				// leaves. The primitive reports its own value again as a segment loses
				// focus, which is no edit, and over a seated default or `today` would
				// write it.
				if (d && stop !== 'year') d = inWholeYear(d);
				reported = d;
				if (d) keepDay(d.day);
				if (typedDay !== undefined) return weigh();
				const next = spell(d);
				if (next === spell(parsed) && !refused) {
					partial = false;
					return;
				}
				if (!d) {
					held = true;
					return;
				}
				partial = d.year < WHOLE_YEAR;
				if (partial) return;
				held = false;
				refused = undefined;
				local = next;
				commit(next);
			}}
		>
			<!-- `data-ghosted` states the rung the way the enum trigger does. The date
			 primitive emits no per-segment placeholder marker (only bits' `select`
			 does), so the tone rides the same attribute, set per segment from the
			 substitution itself; which is also what keeps a half-typed date's own
			 digits at full ink while the segments around them ghost. -->
			<BitsDateField.Input
				class="qm-date qm-control-box qm-focus-ring-within"
				aria-label={labelledBy ? undefined : label}
				aria-labelledby={labelledBy}
				aria-describedby={describedBy}
				data-ghosted={ghost ? '' : undefined}
				data-default={seated || follows ? '' : undefined}
				onkeydown={(e: KeyboardEvent) => {
					if (dayBefore) {
						flushSync();
						keepDay(Number(dayEl()?.textContent));
						dayBefore = undefined;
					}
					settle();
					step(e);
				}}
			>
				{#snippet children({ segments })}
					<!-- Keyed by index: `part` repeats (the `literal` separators between
					 segments all carry it) so a part-keyed block collides. -->
					{@const hour = segments.find((seg) => seg.part === 'hour')?.value}
					{@const twelve = segments.some((seg) => seg.part === 'dayPeriod')}
					{@const first = segments.find((seg) => seg.part !== 'literal')?.part}
					{@const split = segments.findIndex((seg) => seg.part === 'hour')}
					<!-- The space before a time is its own, and the comma the locale joins the two with is
					 not drawn. -->
					{@const dated = split < 0 ? segments : segments.slice(0, split - 1)}
					{#snippet segment(seg: (typeof segments)[number])}
						{@const typed = seg.part === 'day' ? typedDay : undefined}
						{@const year =
							seg.part === 'year' && /^0*\d{1,2}$/.test(seg.value) ? seg.value : undefined}
						{@const shown = typed
							? { text: stop === 'day' ? typed : typed.padStart(2, '0'), ghosted: undefined }
							: year
								? {
										text: String(stop === 'year' ? Number(year) : wholeYear(year)),
										ghosted: undefined
									}
								: segmentText(seg.part, seg.value, hour, twelve)}
						<BitsDateField.Segment
							class="qm-date-segment"
							part={seg.part}
							data-ghosted={shown.ghosted}
						>
							{#snippet child({ props })}
								{@const roving =
									seg.part === 'literal' ? {} : { tabindex: seg.part === (stop ?? first) ? 0 : -1 }}
								{@const day = typed && { 'aria-valuenow': Number(typed), 'aria-valuetext': typed }}
								<span {...props} {...roving} {...day}>{shown.text}</span>
							{/snippet}
						</BitsDateField.Segment>
					{/snippet}
					{#each dated as seg, i (i)}{@render segment(seg)}{/each}
					{#if split >= 0}
						<span class="qm-date-time">
							{#each segments.slice(split) as seg, i (i)}{@render segment(seg)}{/each}
						</span>
					{/if}
					{#if unread}
						<span class="qm-date-unread">{unread}</span>
					{/if}
					{#if !datetime}
						<button
							type="button"
							class="qm-chip qm-tap-floor qm-focus-ring qm-date-today"
							bind:this={todayEl}
							tabindex={stop === TODAY ? 0 : -1}
							aria-pressed={!!follows}
							aria-keyshortcuts="T"
							data-default={follows === 'default' ? '' : undefined}
							onclick={toggle}
						>
							<Icon name={follows ? 'calendar-check' : 'calendar'} /><span
								>{t.strings.dateToday}</span
							>
						</button>
					{/if}
				{/snippet}
			</BitsDateField.Input>
		</BitsDateField.Root>
	{/key}
</span>

<style>
	/* A primitive renders its own element, which a scoped selector cannot reach:
	 styled through the wrapper with `:global`. */
	/* The container is the field's own box: half a phone's line holds a date and the toggle's
	   word, and not its glyph too. The word is what stays, a calendar alone being what opens one. */
	.qm-date-wrap {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		container-type: inline-size;
	}
	/* A table's column is as wide as the date in it, which a container's is not. */
	:global(.qm-object-bare) .qm-date-wrap {
		container-type: normal;
	}
	@container (max-width: 13rem) {
		.qm-date-today > :global(svg) {
			display: none;
		}
	}
	/* Narrower still, as beside another field in a section on a phone, the word would touch the
	   year. */
	@container (max-width: 10.75rem) {
		.qm-date-today {
			display: none;
		}
	}
	:global(.qm-object-bare) .qm-date-today > :global(svg) {
		display: none;
	}
	/* The time wraps whole, never between its hour and its minutes. Wrapped, it starts under the
	   date, so the gap between the two is the date's. */
	.qm-date-time {
		display: inline-flex;
		align-items: center;
		margin-inline-start: calc(-1 * var(--_qm-space-half));
	}
	.qm-date-wrap :global(.qm-date-segment:has(+ .qm-date-time)) {
		margin-inline-end: var(--_qm-space-3);
	}
	/* The box is `.qm-control-box` (controls.css), carried on the primitive's own
	   element beside `.qm-focus-ring-within`; the segments inherit its size and ink
	   rungs, so the field and its neighbours agree without a second rule. */
	.qm-date-wrap :global(.qm-date) {
		display: flex;
		align-items: start;
		width: 100%;
		box-sizing: border-box;
	}
	/* A time, or a value no segment reads, is wider beside a date than half a phone's line.
	   A date alone holds one line: the toggle wrapped under it rests hidden, and the box
	   would stand an empty line taller than its neighbours. */
	.qm-date-long :global(.qm-date) {
		flex-wrap: wrap;
	}
	:global(.qm-object-bare) .qm-date-wrap :global(.qm-date) {
		flex-wrap: nowrap;
	}
	/* The ring rides `.qm-focus-ring-within` (controls.css) rather than the plain
	   marker: focus lives on the segment, so it rings the field, not the segment
	   the caret happens to be in. Tabular figures, so a segment keeps its width as its
	   digits change. */
	.qm-date-wrap :global(.qm-date-segment) {
		padding: 0 var(--_qm-space-half);
		font-variant-numeric: tabular-nums;
		border-radius: var(--_qm-radius-inner);
		outline: none;
	}
	/* The first segment's pad sits inside the box's inset rather than after it, so its
	   digits start on the column every other box's text starts on. */
	.qm-date-wrap :global(.qm-date > .qm-date-segment:first-child) {
		margin-inline-start: calc(-1 * var(--_qm-space-half));
	}
	.qm-date-wrap :global(.qm-date-segment:focus) {
		background: var(--_qm-surface-hover);
	}
	/* An unfilled segment is ghost-toned whatever it prints, at the rung of what it
	 prints: the resolved `default:`'s digits at the default rung, the `dd`/`mm`/`yyyy`
	 hint at the label rung. Shown, never written, either way. The marker is the
	 component's own (see the snippet): the date primitive emits no placeholder
	 attribute of its own. A seated default is the value and still unwritten, so its
	 filled segments take the default rung too. */
	.qm-date-wrap :global(.qm-date-segment[data-ghosted='hint']) {
		color: var(--_qm-ink-label);
	}
	.qm-date-wrap :global(.qm-date-segment[data-ghosted='default']),
	.qm-date-wrap :global(.qm-date[data-default] .qm-date-segment) {
		color: var(--_qm-ink-default);
	}
	/* A separator is punctuation between the parts rather than part of the value, so it
	 takes the label rung whatever the parts beside it hold: at `ink` it stood darker than
	 the hint or the default digits either side of it. */
	.qm-date-wrap :global(.qm-date .qm-date-segment[data-segment='literal']) {
		color: var(--_qm-ink-label);
	}
	/* The toggle's state is its fill and its glyph, never the pointer: a hover fill
	 would read as pressed. Off, it rests hidden until the pointer or the focus is in the
	 field, still holding its width so the digits never shift, and takes no press while hidden: a tap on a date's
	 blank end would write today over it. It sits inside the box's line, so
	 the box stands as tall as the inputs beside it. Its pad sits inside the box's
	 inset, so its label ends on the column the digits start on from the other side,
	 and its fill stands about as far off the box's end as off its top and bottom. */
	.qm-date-unread {
		margin-inline-start: var(--_qm-space-2);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-family: var(--_qm-font-mono);
		color: var(--_qm-ink);
	}
	.qm-date-today {
		margin-inline-start: auto;
		margin-inline-end: calc(-1 * var(--_qm-space-2));
		height: calc(var(--_qm-text-body) * var(--_qm-leading-body));
		padding-block: 0;
		line-height: 1;
		border-radius: var(--_qm-radius-inner);
	}
	.qm-date-today:hover {
		background: transparent;
		color: var(--_qm-ink-label);
	}
	.qm-date-today[aria-pressed='true'] {
		background: var(--_qm-accent-tint);
		color: var(--_qm-ink);
	}
	/* A default-supplied today keeps the pressed fill: the default ink alone says it is
	 shown and not written, as it does for the digits beside it. */
	.qm-date-today[data-default] {
		color: var(--_qm-ink-default);
	}
	.qm-date-wrap:not(:hover, :focus-within) .qm-date-today[aria-pressed='false'] > :global(*) {
		opacity: 0;
	}
	.qm-date-wrap:not(:focus-within) .qm-date-today[aria-pressed='false'] {
		pointer-events: none;
	}
	@media (hover: hover) {
		.qm-date-wrap:hover .qm-date-today[aria-pressed='false'] {
			pointer-events: auto;
		}
	}
</style>

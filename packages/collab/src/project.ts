// The projection: one content field's Y state → the `Content` every client derives from it.
//
// A pure function of the Y state, so two clients holding one state hand their Documents one
// value. Two valid edits can merge into a state no single edit makes: an item added to a list
// another client removed, two slots naming one island, text typed beside a table. The store's
// `repair` reads such a state as the one valid value, deterministically, every id it mints derived
// from the ids involved, so every client reads the same value without writing it.
import type * as Y from 'yjs';
import type {
	Content,
	ContentBlock,
	ContentBlockKind,
	ContentContainer,
	ContentIsland,
	ContentMark,
	RawContent,
	Repair
} from '@quillmark/wasm';
import { core } from './core.js';
import {
	MARK_KEYS,
	SLOT,
	SLOT_PREFIX,
	offsets,
	parsed,
	plain,
	type Attrs,
	type YBlock,
	type YField
} from './shape.js';

/** A content field's records as `repair` reads them: a slot whose island is not one gone, with
 *  its character and attributes. */
export interface Read {
	chars: string[];
	attrs: Attrs[];
	blocks: ContentBlock[];
	containers: ContentContainer[];
	islands: ContentIsland[];
	codec?: 'plain';
}

export interface Projection {
	content: Content;
	/** What `repair` mended to reach `content`, none for a state no merge broke. */
	repairs: Repair[];
	/** The records `repair` read. */
	read: Read;
}

/**
 * The field's value. A peer controls every record it writes, so a state `repair` refuses as not
 * shaped as content is read again record by record, each one `repair` refuses taking its default:
 * a block's kind a paragraph, a slot's content an empty paragraph, and a container or island
 * absent. The read is total over what Y can hold, and each default is a function of the record
 * alone, so every peer reads one value from one state.
 */
export function project(field: YField): Projection {
	try {
		return repaired(readOf(field, false));
	} catch {
		return repaired(readOf(field, true));
	}
}

function repaired(read: Read): Projection {
	const { content, repairs } = core().repair({
		text: read.chars.join(''),
		blocks: read.blocks,
		containers: read.containers,
		marks: deriveMarks(read.chars, read.attrs),
		islands: read.islands,
		...(read.codec ? { codec: read.codec } : {})
	});
	return { content, repairs, read };
}

/** Whether `repair` reads `raw` rather than refusing it as not shaped as content. */
function shaped(raw: RawContent): boolean {
	try {
		core().repair(raw);
		return true;
	} catch {
		return false;
	}
}

/** The records of `field`; `strict`, each refused record as its default. */
function readOf(field: YField, strict: boolean): Read {
	const containers = [...field.containers.entries()].map(([id, record]) =>
		containerOf(id, plain(record))
	);
	const blocks = field.blocks.map((b) => contentBlock(b, strict));
	const base = field.codec ? { codec: field.codec } : {};
	if (!strict)
		return {
			chars: field.chars,
			attrs: field.attrs,
			blocks,
			containers,
			islands: field.islands.map((m) => (m && islandOf(m)) as ContentIsland),
			...base
		};
	const chars: string[] = [];
	const attrs: Attrs[] = [];
	const islands: ContentIsland[] = [];
	let k = 0;
	field.chars.forEach((ch, i) => {
		if (ch === SLOT) {
			const map = field.islands[k++];
			const island = map && islandOf(map, true);
			if (!island) return;
			islands.push(island);
		}
		chars.push(ch);
		attrs.push(field.attrs[i]);
	});
	return {
		chars,
		attrs,
		blocks,
		containers: containers.filter((c) =>
			shaped({ text: '', blocks: [{ id: 'b', kind: 'para', path: [c.id] }], containers: [c] })
		),
		islands,
		...base
	};
}

/** Whether a mend's write-back inserts text or a slot, which only a session's leader
 *  writes back. */
export const inserts = (r: Repair): boolean =>
	r.inserts === true || (r.repair === 'in_slot' && inserts(r.inner));

export const containerOf = (id: string, record: unknown): ContentContainer =>
	({ ...(record as object), id }) as ContentContainer;

/** A block from its Y record. A kind that is not a JSON object naming one reads as a paragraph,
 *  and, `strict`, so does one `repair` refuses. */
export function contentBlock(b: YBlock, strict = false): ContentBlock {
	const kind = kindOf(b.kind);
	const read = strict && !shaped({ text: '', blocks: [{ ...kind, id: 'b' }] }) ? PARA : kind;
	return { ...read, id: b.id, ...(b.path.length ? { path: b.path } : {}) };
}

const PARA: ContentBlockKind = { kind: 'para' };

function kindOf(text: string): ContentBlockKind {
	const k = parsed(text) as { kind?: unknown; attrs?: unknown } | null | undefined;
	if (!k || typeof k !== 'object' || Array.isArray(k) || typeof k.kind !== 'string') return PARA;
	return { kind: k.kind, ...(k.attrs !== undefined ? { attrs: k.attrs } : {}) } as ContentBlockKind;
}

/** An island from its map. An id that is not a string reads as none, for `repair` to mint;
 *  `strict`, a slot `repair` refuses reads as an empty paragraph, and an island it refuses as
 *  absent. */
export function islandOf(map: Y.Map<unknown>, strict = false): ContentIsland | undefined {
	const slots: Record<string, Content> = {};
	for (const [key, value] of map.entries())
		if (key.startsWith(SLOT_PREFIX)) {
			const slot = plain(value) as Content;
			slots[key.slice(SLOT_PREFIX.length)] =
				strict && !shaped(slot) ? { text: '', blocks: [{ id: '', kind: 'para' }] } : slot;
		}
	const id = map.get('id');
	const island = {
		id: typeof id === 'string' ? id : '',
		type: map.get('type'),
		props: plain(map.get('props')),
		...(Object.keys(slots).length ? { slots } : {})
	} as ContentIsland;
	if (strict && !shaped({ text: SLOT, blocks: [{ id: 'b', kind: 'para' }], islands: [island] }))
		return undefined;
	return island;
}

export function deriveMarks(chars: string[], attrs: Attrs[]): ContentMark[] {
	const at = offsets(chars);
	const marks: ContentMark[] = [];
	for (const key of MARK_KEYS) {
		let start = -1;
		let value: unknown = null;
		for (let i = 0; i <= chars.length; i++) {
			const v = i < chars.length && chars[i] !== '\n' ? markValue(key, attrs[i][key]) : null;
			if (v === value && start >= 0) continue;
			if (start >= 0) marks.push(markOf(key, value, at[start], at[i]));
			start = v === null ? -1 : i;
			value = v;
		}
	}
	return marks.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** A mark's value at one character: `null` for none, and for a `link` or `font_family` that is
 *  not a string. */
function markValue(key: string, value: unknown): unknown {
	if (key === 'link' || key === 'font_family') return typeof value === 'string' ? value : null;
	return value ?? null;
}

function markOf(key: string, value: unknown, start: number, end: number): ContentMark {
	if (key === 'link') return { type: 'link', attrs: { url: value as string }, start, end };
	if (key === 'font_family')
		return { type: 'font_family', attrs: { name: value as string }, start, end };
	return { type: key as 'strong', start, end };
}

// A table on the clipboard lands as a table island in a block leaf, and over the grid in a
// table's cell. Two spellings carry one: an HTML `<table>`, and the tab-separated text a
// spreadsheet writes beside it, which ProseMirror hands over only where the clipboard holds
// no HTML. Either builds its props through `normalizeTable`; an island arrives with no id,
// which the paste's island pass mints (`islands.ts`). Nothing the source styled a table
// with has a reader here, so a pasted table takes the document's face.
import { DOMParser, Fragment, Slice } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
import { Transform } from 'prosemirror-transform';
import type { EditorProps } from 'prosemirror-view';
import type { GridCell, TableGrid } from './table.js';
import { lineIslands, storeText } from './breaks.js';
import { storableText } from './storable.js';
import { pmToContent } from './encode.js';
import { blockSchema, cellSchema } from './schema.js';
import { arriving, HARD_BREAK } from './islands.js';
import { emptyCell, islandOf, normalizeTable } from './table.js';

const schemaRules = DOMParser.fromSchema(blockSchema).rules;

const NOT_IN_CELL = new Set(['island_block', 'figure', 'caption']);

/** What a cell's markup is read with: the schema's rules less a block island's and a figure's, so
 *  either inside a cell is the text it holds. */
const cellParser = new DOMParser(
	blockSchema,
	schemaRules.filter((rule) => !('node' in rule && NOT_IN_CELL.has(rule.node ?? '')))
);

/** A `<td>` or `<th>` as a cell: its blocks and each `<br>` are a break, one `U+2028`
 *  in the text (`cellContent`), and its marks the ones the schema's rules read. Whitespace
 *  at the cell's edges is dropped, which is where a source's empty paragraph lands. */
function cellFromDOM(el: HTMLElement): GridCell {
	const doc = cellParser.parse(el);
	const blank = cellSchema.topNodeType.createAndFill()!;
	const tr = new Transform(doc.copy(arriving(blank, doc.content)));
	storeText(tr);
	lineIslands(tr, cellSchema);
	const parsed = pmToContent(tr.doc);
	const text = parsed.text.replaceAll('\n', HARD_BREAK);
	const marks = parsed.marks ?? [];
	const lead = text.length - text.trimStart().length;
	const kept = text.trim();
	const end = kept.length;
	return {
		text: kept,
		marks: marks.flatMap((m) => {
			const start = Math.max(0, m.start - lead);
			const stop = Math.min(end, m.end - lead);
			return start < stop ? [{ ...m, start, end: stop }] : [];
		}),
		...(parsed.islands && { islands: parsed.islands })
	};
}

/**
 * A `<table>` as table props, or `null` where it holds no cell. Rows run in the order the
 * DOM's `rows` gives them, a `<thead>`'s first, and the first is the header. A merged
 * cell splits: its content in the first slot it covers and an empty cell in each other,
 * so the cells beside and under it keep their columns.
 */
function tableFromDOM(table: HTMLTableElement): TableGrid | null {
	const rows = Array.from(table.rows);
	const grid: GridCell[][] = rows.map(() => []);
	rows.forEach((tr, r) => {
		let c = 0;
		for (const td of Array.from(tr.cells)) {
			while (grid[r][c]) c++;
			const across = Math.max(1, td.colSpan);
			const down = Math.min(td.rowSpan || rows.length, rows.length - r);
			for (let dr = 0; dr < down; dr++)
				for (let dc = 0; dc < across; dc++)
					grid[r + dr][c + dc] = dr || dc ? emptyCell() : cellFromDOM(td);
			c += across;
		}
	});
	if (!grid.some((row) => row.length)) return null;
	// A row a merge reached into past its own cells has holes.
	const [header = [], ...body] = grid.map((row) => Array.from(row, (cell) => cell ?? emptyCell()));
	return normalizeTable({ header, rows: body, aligns: [] });
}

const QUOTED = /"((?:[^"]|"")*)"(?=[\t\r\n]|$)/y;
const BARE = /[^\t\r\n]*/y;

/**
 * Tab-separated text as table props, the first line the header, or `null` unless every
 * line holds a tab and some cell holds more than whitespace. A cell in double quotes is
 * one cell whose tabs, line ends and doubled quotes are its text, which is how Excel and
 * Sheets write a cell holding any of the three; a quote not closed that way is literal.
 * The line ends closing the text are the spreadsheet's terminator, not an empty row.
 */
function tableFromText(text: string): TableGrid | null {
	const body = text.replace(/[\r\n]+$/, '');
	const lines: string[][] = [[]];
	let at = 0;
	for (;;) {
		QUOTED.lastIndex = BARE.lastIndex = at;
		const quoted = QUOTED.exec(body);
		const cell = quoted ? quoted[1].replace(/""/g, '"') : BARE.exec(body)![0];
		lines.at(-1)!.push(storableText(cell));
		at = quoted ? QUOTED.lastIndex : BARE.lastIndex;
		if (at >= body.length) break;
		if (body[at] === '\t') at += 1;
		else {
			at += body.startsWith('\r\n', at) ? 2 : 1;
			lines.push([]);
		}
	}
	if (!lines.every((cells) => cells.length > 1)) return null;
	if (!lines.some((cells) => cells.some((cell) => cell.trim()))) return null;
	const [header = [], ...rows] = lines.map((cells) => cells.map((t) => ({ text: t, marks: [] })));
	return normalizeTable({ header, rows, aligns: [] });
}

/** The schema's parse with a `<table>` read as an island rather than as its cells' text. */
const clipboardParser = new DOMParser(blockSchema, [
	{
		tag: 'table',
		node: 'island_block',
		getAttrs: (el) => {
			const props = tableFromDOM(el as HTMLTableElement);
			return props ? { islandType: 'table', ...islandOf(props) } : false;
		}
	},
	...schemaRules
]);

/**
 * A block leaf's table paste: the clipboard's parse for HTML, and for text that is
 * tab-separated. A paste as plain text keeps the text, tabs and all. A cell's own view
 * mounts {@link cellTablePastePlugin} in its place.
 */
export function tablePastePlugin(): Plugin {
	return new Plugin({
		props: {
			clipboardParser,
			// A falsy return declines, handing the text to ProseMirror's own split into
			// paragraphs; the prop's type has no spelling for it.
			clipboardTextParser: ((text, _context, plain) => {
				const props = plain ? null : tableFromText(text);
				if (!props) return null;
				const island = blockSchema.nodes.island_block.create({
					islandType: 'table',
					...islandOf(props)
				});
				return new Slice(Fragment.from(island), 0, 0);
			}) as EditorProps['clipboardTextParser']
		}
	});
}

/** Markup holding no text a reader sees: what a source writes around the table it copied. */
const UNSEEN = 'style, script, template, title, meta, link';

/**
 * The one table a clipboard's markup holds, as table props, or `null` where it holds none, more
 * than one, or text outside it: a paste of prose and a table together is not a grid.
 */
function tableFromHTML(html: string, owner: Document): TableGrid | null {
	const parser = owner.defaultView?.DOMParser;
	if (!parser) return null;
	const { body } = new parser().parseFromString(html, 'text/html');
	const tables = Array.from(body.querySelectorAll('table')).filter(
		(table) => !table.parentElement?.closest('table')
	);
	if (tables.length !== 1) return null;
	const [table] = tables as [HTMLTableElement];
	const outside = body.cloneNode(true) as HTMLElement;
	outside.querySelectorAll(`table, ${UNSEEN}`).forEach((el) => el.remove());
	if (outside.textContent?.trim()) return null;
	return tableFromDOM(table);
}

/**
 * A table cell's table paste: a table of more than one cell on the clipboard, as markup or as
 * tab-separated text, is handed to `land` with the cell's position, which writes it over the grid
 * from there. A table of one cell, and a paste as plain text, are the cell's own inline paste.
 *
 * ProseMirror decides between the clipboard's markup and its text, and only it knows a paste as
 * plain text, so the table is read where it hands each over: `transformPastedHTML` for the
 * markup, `clipboardTextParser` for the text. The paste's handler takes what that read left.
 */
export function cellTablePastePlugin(land: (grid: TableGrid) => boolean): Plugin {
	let read: TableGrid | null = null;
	const take = (): TableGrid | null => {
		const grid = read;
		read = null;
		return grid && (grid.rows.length > 0 || grid.aligns.length > 1) ? grid : null;
	};
	return new Plugin({
		props: {
			handleDOMEvents: {
				paste: () => {
					read = null;
					return false;
				},
				drop: () => {
					read = null;
					return false;
				}
			},
			transformPastedHTML: (html, view) => {
				read = tableFromHTML(html, view.dom.ownerDocument);
				return html;
			},
			// A falsy return declines, as the block leaf's does.
			clipboardTextParser: ((text, _context, plain): Slice | null => {
				read = plain ? null : tableFromText(text);
				return null;
			}) as EditorProps['clipboardTextParser'],
			handlePaste: () => {
				const grid = take();
				return !!grid && land(grid);
			}
		}
	});
}

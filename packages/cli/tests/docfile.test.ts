/**
 * The app's document file (`client/docfile.ts`), in Node: the name a document saves under and
 * the name a file opens as, each the other's inverse.
 */

import { describe, expect, it } from 'vitest';
import { EXTENSION, fileNameOf, nameOfFile } from '../client/docfile.js';

describe('a document file', () => {
	it('is named after the document, and opens under that name', () => {
		const file = fileNameOf('Q3 memo, draft', 'memo-1.0.0');
		expect(file.endsWith(EXTENSION)).toBe(true);
		expect(nameOfFile(file)).toBe('Q3 memo, draft');
	});

	it('drops what a file system refuses from the name', () => {
		expect(nameOfFile(fileNameOf('a/b: c?', 'memo-1.0.0'))).toBe('a b c');
	});

	it('falls back where the name leaves nothing', () => {
		expect(nameOfFile(fileNameOf('', 'memo-1.0.0'))).toBe('memo-1.0.0');
		expect(nameOfFile(fileNameOf('???', 'memo-1.0.0'))).toBe('memo-1.0.0');
	});

	it('opens a second download of one name under that name and its number', () => {
		const stem = nameOfFile(fileNameOf('memo', 'x'));
		const second = fileNameOf('memo', 'x').replace(/\.json$/, ' (1).json');
		expect(nameOfFile(second)).toBe(`${stem} (1)`);
	});

	it('opens any JSON file under its own name', () => {
		expect(nameOfFile('from-the-api.json')).toBe('from-the-api');
		expect(nameOfFile('notes.quillmark.txt.json')).toBe('notes.quillmark.txt');
	});
});

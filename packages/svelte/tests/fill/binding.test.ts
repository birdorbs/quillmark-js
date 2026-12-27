import { describe, it, expect, afterEach } from 'vitest';
import type { Document, Quill } from '@quillmark/wasm';
import { createBinding } from '$lib/fill/binding';
import { quillFromYaml } from '../helpers/fixtures.js';

const YAML = `
quill:
  name: bound
  version: 0.1.0
  backend: typst
  description: fields for Fill's binding
schema:
  document:
    fields:
      name:
        type: text
      greeting:
        type: text
        default: Hello
      due:
        type: date
        default: "2026-01-01"
      count:
        type: integer
      lines:
        type: array
        items:
          type: text
      contact:
        type: object
        properties:
          email:
            type: text
  row:
    title:
      default: Untitled row
    fields:
      label:
        type: text
`;

let quill: Quill;
let doc: Document;
function bound() {
	quill = quillFromYaml(YAML);
	doc = quill.seedDocument();
	return createBinding(quill, doc);
}
afterEach(() => {
	doc.free();
	quill.free();
});

describe("Fill's binding", () => {
	it('reads a text field as the string it spells, and writes one back', () => {
		const binding = bound();
		binding.write('document.name', 'Pam');
		expect(binding.at('document.name')).toMatchObject({
			value: 'Pam',
			answered: true,
			name: 'name'
		});
		expect(binding.at('document.name')?.schema.type).toBe('text');
	});

	it('reads and writes a card title at the path its page region names', () => {
		const binding = bound();
		doc.unchecked.insertCard({ kind: 'row' });
		expect(binding.at('cards.row[0].title')).toMatchObject({
			value: { text: 'Untitled row' },
			answered: false
		});
		binding.write('cards.row[0].title', 'Reams');
		expect(doc.card(0).title?.text).toBe('Reams');
		expect(binding.at('cards.row[0].title')).toMatchObject({
			value: { text: 'Reams' },
			answered: true
		});
	});

	it('tells a default from an answer', () => {
		const binding = bound();
		expect(binding.at('document.greeting')?.answered).toBe(false);
		binding.write('document.greeting', 'Hi');
		expect(binding.at('document.greeting')).toMatchObject({ value: 'Hi', answered: true });
	});

	it('clears to nothing held, and to empty where a default would print again', () => {
		const binding = bound();
		const resting = binding.at('document.name');
		binding.write('document.name', 'Pam');
		binding.write('document.name', undefined);
		expect(binding.at('document.name')).toEqual(resting);
		binding.write('document.greeting', undefined);
		expect(binding.at('document.greeting')).toMatchObject({ value: '', answered: true });
		binding.write('document.due', undefined);
		expect(binding.at('document.due')).toMatchObject({ value: '', answered: true });
	});

	it('writes inside a field, leaving what is beside the leaf', () => {
		const binding = bound();
		binding.write('document.lines', ['one', 'two']);
		binding.write('document.lines[1]', 'second');
		binding.write('document.lines[3]', 'fourth');
		expect(binding.at('document.lines')?.value).toEqual(['one', 'second', '', 'fourth']);
		binding.write('document.lines[0]', undefined);
		expect(binding.at('document.lines[0]')).toMatchObject({ value: '', answered: false });
		binding.write('document.contact.email', 'a@example.com');
		expect(binding.at('document.contact.email')).toMatchObject({
			value: 'a@example.com',
			answered: true,
			name: 'email'
		});
	});

	it('writes a card by its place in the document', () => {
		const binding = bound();
		quill.writer(doc).addCard('row');
		binding.read();
		binding.write('cards.row[0].label', 'first');
		expect(binding.at('cards.row[0].label')).toMatchObject({ value: 'first', kind: 'row' });
	});

	it('throws what the writer refuses, and leaves the document as it was', () => {
		const binding = bound();
		binding.write('document.count', 3);
		expect(() => binding.write('document.count', 'three')).toThrow();
		expect(binding.at('document.count')?.value).toBe(3);
	});
});

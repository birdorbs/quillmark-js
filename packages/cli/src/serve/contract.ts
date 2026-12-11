/**
 * What `serve` answers, as one table: four operations, each with a name, a description and the
 * JSON Schemas of what it takes and returns. The REST routes and the OpenAPI document are read
 * off this table, and the names and schemas are what tools for an agent would be made from, so
 * no face can say a different thing (INVARIANTS §"The app").
 */

import type { Schema } from './schema.js';

export const FORMATS = ['pdf', 'docx', 'png', 'svg'] as const;
export type Format = (typeof FORMATS)[number];

const diagnostic: Schema = {
	type: 'object',
	description: "One of the engine's diagnostics, passed through unchanged.",
	required: ['severity', 'message'],
	properties: {
		severity: { type: 'string', enum: ['error', 'warning'] },
		code: { type: 'string' },
		message: { type: 'string' },
		path: {
			type: 'string',
			description: 'Where in the document, as `cards.indorsement[0].date`.'
		},
		location: {
			type: 'object',
			description: "Where in the quill's own files.",
			properties: {
				file: { type: 'string' },
				line: { type: 'integer' },
				column: { type: 'integer' }
			}
		},
		hint: { type: 'string' },
		args: { type: 'object' }
	}
};

const diagnostics: Schema = { type: 'array', items: diagnostic };

const reference: Schema = {
	type: 'string',
	description: 'A quill: `name`, `name@1.2` or `name@1.2.3`.',
	pattern: '^[a-z][a-z0-9_]*(@[0-9]+(\\.[0-9]+){0,2})?$'
};

const authoring: Schema = {
	type: 'object',
	description:
		"The engine's authoring document, the shape a quill's `schema` describes: `fields`, `body` and `cards`.",
	$comment: "Each quill's own shape is `get_quill`'s `schema`."
};

const documentIn: Schema = {
	anyOf: [
		{ type: 'string', description: 'Markdown, whose `$quill:` line names its quill.' },
		authoring
	]
};

const documentOut: Schema = {
	type: 'object',
	description: 'One document in both forms.',
	required: ['markdown', 'document'],
	additionalProperties: false,
	properties: { markdown: { type: 'string' }, document: authoring }
};

const formats: Schema = { type: 'array', items: { type: 'string', enum: [...FORMATS] } };

const failure: Schema = {
	type: 'object',
	required: ['ok', 'error', 'diagnostics'],
	additionalProperties: false,
	properties: {
		ok: { enum: [false] },
		error: {
			type: 'object',
			required: ['code', 'message'],
			additionalProperties: false,
			properties: {
				code: { type: 'string', pattern: '^serve::' },
				message: { type: 'string' },
				hint: { type: 'string' }
			}
		},
		diagnostics
	}
};

export interface Operation {
	name: 'list_quills' | 'get_quill' | 'validate_document' | 'render_document';
	description: string;
	method: 'GET' | 'POST';
	/** The route, with `{ref}` where the reference rides in the path. */
	path: string;
	input: Schema;
	output: Schema;
}

export const OPERATIONS: readonly Operation[] = [
	{
		name: 'list_quills',
		description:
			'Every quill the app serves: its name, its versions newest first, and the newest version’s description, backend and output formats.',
		method: 'GET',
		path: '/api/quills',
		input: { type: 'object', additionalProperties: false },
		output: {
			type: 'object',
			required: ['ok', 'quills'],
			additionalProperties: false,
			properties: {
				ok: { enum: [true] },
				quills: {
					type: 'array',
					items: {
						type: 'object',
						required: ['name', 'versions', 'description', 'backend', 'formats'],
						additionalProperties: false,
						properties: {
							name: { type: 'string' },
							versions: { type: 'array', items: { type: 'string' }, minItems: 1 },
							description: { type: 'string' },
							backend: { type: 'string' },
							formats
						}
					}
				}
			}
		}
	},
	{
		name: 'get_quill',
		description:
			'One quill: the JSON Schema of its authoring document, its blank form, and its example where it declares one, each in both forms. The schema is what a document for `validate_document` and `render_document` fills in.',
		method: 'GET',
		path: '/api/quills/{ref}',
		input: {
			type: 'object',
			required: ['quill'],
			additionalProperties: false,
			properties: { quill: reference }
		},
		output: {
			type: 'object',
			required: ['ok', 'ref', 'description', 'backend', 'formats', 'schema', 'blank'],
			additionalProperties: false,
			properties: {
				ok: { enum: [true] },
				ref: { type: 'string' },
				description: { type: 'string' },
				backend: { type: 'string' },
				formats,
				schema: { type: 'object', description: "JSON Schema of the quill's authoring document." },
				blank: documentOut,
				example: documentOut
			}
		}
	},
	{
		name: 'validate_document',
		description:
			"A document held to its quill's schema. `ok` is false where any diagnostic is an error; the canonical document comes back for a repair turn. A verdict is data, so a document that fails is still a 200.",
		method: 'POST',
		path: '/api/validate',
		input: {
			type: 'object',
			required: ['document'],
			additionalProperties: false,
			properties: {
				document: documentIn,
				quill: { ...reference, description: 'Needed where the document is the authoring form.' }
			}
		},
		output: {
			type: 'object',
			required: ['ok', 'diagnostics'],
			additionalProperties: false,
			properties: {
				ok: { type: 'boolean' },
				ref: { type: 'string' },
				diagnostics,
				document: documentOut
			}
		}
	},
	{
		name: 'render_document',
		description:
			"A document rendered to PDF, Word, PNG or SVG. With no document, the quill's example, or its blank form under `blank`. Asked for JSON, it answers with each artifact's bytes in base64; otherwise with the one artifact's bytes.",
		method: 'POST',
		path: '/api/render',
		input: {
			type: 'object',
			additionalProperties: false,
			properties: {
				document: documentIn,
				quill: reference,
				format: { type: 'string', enum: [...FORMATS], description: 'Default: pdf.' },
				today: {
					type: 'string',
					pattern: '^\\d{4}-\\d{2}-\\d{2}$',
					description: "The date a `today` field renders as. Default: the server's local date."
				},
				ppi: { type: 'number', minimum: 1, description: 'Pixels per inch for png. Default: 144.' },
				title: { type: 'string', description: 'The PDF or Word document title.' },
				pages: {
					type: 'array',
					items: { type: 'integer', minimum: 0 },
					description: 'A subset of pages, from 0.'
				},
				blank: { type: 'boolean', description: 'The blank form, where no document is given.' },
				attachments: {
					type: 'object',
					additionalProperties: { type: 'string' },
					description:
						"The files a document's images name, by attachment key, in base64. Multipart carries them as file parts instead."
				}
			}
		},
		output: {
			type: 'object',
			required: ['ok', 'ref', 'format', 'diagnostics', 'artifacts'],
			additionalProperties: false,
			properties: {
				ok: { enum: [true] },
				ref: { type: 'string' },
				format: { type: 'string', enum: [...FORMATS] },
				diagnostics,
				artifacts: {
					type: 'array',
					items: {
						type: 'object',
						required: ['mimeType', 'size'],
						additionalProperties: false,
						properties: {
							page: { type: 'integer' },
							mimeType: { type: 'string' },
							size: { type: 'integer' },
							bytes: { type: 'string', description: 'Base64.' }
						}
					}
				}
			}
		}
	}
];

/** Every failure's body. */
export const FAILURE: Schema = failure;

export const operation = (name: Operation['name']): Operation =>
	OPERATIONS.find((o) => o.name === name)!;

/** The OpenAPI 3.1 document, read off `OPERATIONS`. */
export function openapi(version: string): Record<string, unknown> {
	const paths: Record<string, Record<string, unknown>> = {};
	for (const op of OPERATIONS) {
		const responses = {
			'200': { description: 'Done.', content: { 'application/json': { schema: op.output } } },
			default: { description: 'Refused.', content: { 'application/json': { schema: failure } } }
		};
		const entry: Record<string, unknown> =
			op.method === 'GET'
				? {
						operationId: op.name,
						description: op.description,
						parameters: op.path.includes('{ref}')
							? [{ name: 'ref', in: 'path', required: true, schema: reference }]
							: [],
						responses
					}
				: {
						operationId: op.name,
						description: op.description,
						requestBody: {
							required: true,
							content: { 'application/json': { schema: op.input } }
						},
						responses
					};
		paths[op.path] = { [op.method.toLowerCase()]: entry };
	}
	return {
		openapi: '3.1.0',
		info: { title: 'quillmark serve', version },
		paths
	};
}

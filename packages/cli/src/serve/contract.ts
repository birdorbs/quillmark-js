/**
 * What `serve` answers, as one table: five operations, each with a name, a description and the
 * JSON Schemas of what it takes and returns. The REST routes, the OpenAPI document and the MCP
 * tools are read off this table, so no face can say a different thing (INVARIANTS §"The app").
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
	pattern: '^[a-z][a-z0-9_]{0,63}(@[0-9]+\\.[0-9]+(\\.[0-9]+)?)?$'
};

const authoring: Schema = {
	type: 'object',
	description:
		"The engine's authoring document, the shape a quill's `schema` describes: `fields`, `body` and `cards`.",
	$comment: "Each quill's own shape is `get_quill`'s `schema`."
};

const documentIn: Schema = {
	anyOf: [
		{
			type: 'string',
			description:
				'Markdown, whose `$quill:` line names its quill; or a link to a document in this app, copied whole.'
		},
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

const title: Schema = {
	type: 'string',
	description: 'What a person calls the template, `main.title`, where the quill declares one.'
};

const attachments: Schema = {
	type: 'object',
	additionalProperties: { type: 'string' },
	description:
		"The files a document's images name, by attachment key, in base64. Multipart carries them as file parts instead."
};

const formats: Schema = { type: 'array', items: { type: 'string', enum: [...FORMATS] } };

const failure: Schema = {
	type: 'object',
	required: ['ok', 'error', 'diagnostics'],
	additionalProperties: false,
	properties: {
		ok: { type: 'boolean', const: false },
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
	name: 'list_quills' | 'get_quill' | 'validate_document' | 'render_document' | 'link_document';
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
			'Every quill the app serves: its name, its versions newest first, and the newest version’s title, description, backend and output formats.',
		method: 'GET',
		path: '/api/quills',
		input: { type: 'object', additionalProperties: false },
		output: {
			type: 'object',
			required: ['ok', 'quills'],
			additionalProperties: false,
			properties: {
				ok: { type: 'boolean', const: true },
				quills: {
					type: 'array',
					items: {
						type: 'object',
						required: ['name', 'versions', 'description', 'backend', 'formats'],
						additionalProperties: false,
						properties: {
							name: { type: 'string' },
							title,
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
			'One quill: the JSON Schema of its authoring document, its blank form, and its example where it declares one, each in both forms. The schema is what a document fills in.',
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
				ok: { type: 'boolean', const: true },
				ref: { type: 'string' },
				title,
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
			'Every check a PDF render makes of a document: its schema, its images, its letters and what the template itself checks. `ok` is false where any diagnostic is an error, and a warning, such as totals that do not agree, is for you to settle. The document comes back in both forms, to edit and send again.',
		method: 'POST',
		path: '/api/validate',
		input: {
			type: 'object',
			required: ['document'],
			additionalProperties: false,
			properties: {
				document: documentIn,
				quill: { ...reference, description: 'Needed where the document is the authoring form.' },
				attachments
			}
		},
		output: {
			type: 'object',
			required: ['ok', 'diagnostics'],
			additionalProperties: false,
			properties: {
				ok: { type: 'boolean' },
				ref: { type: 'string' },
				pages: { type: 'integer', description: 'How many pages the PDF has, where it renders.' },
				diagnostics,
				document: documentOut
			}
		}
	},
	{
		name: 'render_document',
		description:
			"A document rendered to PDF, Word, PNG or SVG. Asked for JSON, it answers with each artifact's bytes in base64; otherwise with the one artifact's bytes. Under `strict`, a document that `validate_document` finds anything in is a 422 with the diagnostics.",
		method: 'POST',
		path: '/api/render',
		input: {
			type: 'object',
			required: ['document'],
			additionalProperties: false,
			properties: {
				document: documentIn,
				quill: { ...reference, description: 'Needed where the document is the authoring form.' },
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
					description: 'A subset of png or svg pages, from 0, each named once.'
				},
				strict: {
					type: 'boolean',
					description:
						'Refuse a document that draws any warning `validate_document` lists. What Word cannot hold, a `docx::` warning, refuses nothing.'
				},
				attachments
			}
		},
		output: {
			type: 'object',
			required: ['ok', 'ref', 'format', 'diagnostics', 'artifacts'],
			additionalProperties: false,
			properties: {
				ok: { type: 'boolean', const: true },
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
	},
	{
		name: 'link_document',
		description:
			"A link that opens the document in this app's web page, for a person to review, finish and download: the document rides in the link's fragment, so the server keeps nothing. A link carries no images: tell the person to add them on the page. The diagnostics are the schema's alone, so validate first; a document with errors still makes a link.",
		method: 'POST',
		path: '/api/link',
		input: {
			type: 'object',
			required: ['document'],
			additionalProperties: false,
			properties: {
				document: documentIn,
				quill: { ...reference, description: 'Needed where the document is the authoring form.' },
				name: { type: 'string', description: 'What the page names the document.' }
			}
		},
		output: {
			type: 'object',
			required: ['ok', 'ref', 'url', 'fragment', 'diagnostics'],
			additionalProperties: false,
			properties: {
				ok: { type: 'boolean', const: true },
				ref: { type: 'string' },
				url: {
					type: 'string',
					description:
						"The link, at the address the request reached, a proxy's `X-Forwarded-Host` and `X-Forwarded-Proto` first."
				},
				fragment: {
					type: 'string',
					description:
						"The link's `#doc=` fragment, for an app served under another address or path."
				},
				diagnostics
			}
		}
	}
];

/** Every failure's body. */
export const FAILURE: Schema = failure;

export const operation = (name: Operation['name']): Operation =>
	OPERATIONS.find((o) => o.name === name)!;

const REFUSALS: Record<string, string> = {
	'400': 'The request does not fit the operation.',
	'403': 'A browser page at an origin `api.cors_origins` does not list.',
	'404': 'No such quill is served, or no page here opens a link.',
	'413': 'Over a size limit.',
	'415': 'Neither JSON, Markdown nor multipart.',
	'422': 'The document does not parse or render, or `strict` refuses its warnings.',
	'500': 'The engine failed on this document.',
	'503':
		'Every render process is busy and the queue is full, or the requests in hand are too large together.',
	'504': 'Over the render timeout.'
};

const STATUSES: Record<Operation['name'], string[]> = {
	list_quills: ['403'],
	get_quill: ['400', '403', '404'],
	validate_document: ['400', '403', '404', '413', '415', '500', '503', '504'],
	render_document: ['400', '403', '404', '413', '415', '422', '500', '503', '504'],
	link_document: ['400', '403', '404', '413', '415', '422', '500', '503', '504']
};

const retryAfter = {
	'Retry-After': { description: 'Seconds to wait.', schema: { type: 'integer' } }
};

const MIME: Record<Format, string> = {
	pdf: 'application/pdf',
	docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	png: 'image/png',
	svg: 'image/svg+xml'
};

const health: Schema = {
	type: 'object',
	required: ['ok', 'workers'],
	properties: {
		ok: { type: 'boolean' },
		workers: {
			type: 'object',
			required: ['ready', 'size'],
			properties: { ready: { type: 'integer' }, size: { type: 'integer' } }
		}
	}
};

function responses(op: Operation): Record<string, unknown> {
	const done: Record<string, unknown> = {
		'application/json': { schema: op.output }
	};
	const headers: Record<string, unknown> = {};
	if (op.name === 'render_document') {
		for (const format of FORMATS)
			done[MIME[format]] = { schema: { type: 'string', contentMediaType: MIME[format] } };
		Object.assign(headers, {
			'Content-Disposition': {
				description: 'The file name, where the answer is one file.',
				schema: { type: 'string' }
			},
			'X-Quillmark-Warnings': {
				description: 'How many warnings the JSON answer would list, where the answer is one file.',
				schema: { type: 'integer' }
			}
		});
	}
	const out: Record<string, unknown> = {
		'200': {
			description:
				op.name === 'render_document'
					? 'Rendered: under `Accept: application/json` every page in base64, otherwise the one file.'
					: 'Done.',
			...(Object.keys(headers).length === 0 ? {} : { headers }),
			content: done
		}
	};
	for (const status of STATUSES[op.name])
		out[status] = {
			description: REFUSALS[status],
			...(status === '503' ? { headers: retryAfter } : {}),
			content: { 'application/json': { schema: failure } }
		};
	return out;
}

/** The input's scalar fields, which a Markdown body takes as query parameters. */
function queryParameters(op: Operation): Record<string, unknown>[] {
	const properties = (op.input.properties ?? {}) as Record<string, Schema>;
	return Object.entries(properties)
		.filter(([name]) => name !== 'document' && name !== 'attachments')
		.map(([name, schema]) => ({
			name,
			in: 'query',
			description: `Only beside a \`text/markdown\` body.${name === 'pages' ? ' Comma-separated.' : ''}`,
			...(name === 'pages' ? { style: 'form', explode: false } : {}),
			schema
		}));
}

/** A served quill and a document of it, which the document's examples are made from. */
export interface Sample {
	ref: string;
	markdown: string;
}

/** A quill's name, the JSON Schema of its newest version's authoring document, and that
 *  version's example, else its blank form, in the authoring form. */
export interface Served {
	name: string;
	schema: Record<string, unknown>;
	document?: unknown;
}

/** One JSON example per served quill, else the sample's Markdown. */
function jsonExamples(sample?: Sample, quills: readonly Served[] = []): Record<string, unknown> {
	const named = quills.filter((q) => q.document !== undefined);
	if (named.length > 0)
		return {
			examples: Object.fromEntries(
				named.map((q) => [
					q.name,
					{
						summary: `A ${q.name} document, as #/components/schemas/${q.name} describes.`,
						value: { quill: q.name, document: q.document }
					}
				])
			)
		};
	return sample === undefined ? {} : { example: { document: sample.markdown } };
}

function requestBody(
	op: Operation,
	sample?: Sample,
	quills?: readonly Served[]
): Record<string, unknown> {
	const content: Record<string, unknown> = {
		'application/json': { schema: op.input, ...jsonExamples(sample, quills) },
		'text/markdown': {
			schema: {
				type: 'string',
				description: 'The document, whose `$quill:` line names its quill.'
			},
			...(sample === undefined ? {} : { example: sample.markdown })
		}
	};
	if (op.input.properties?.attachments !== undefined)
		content['multipart/form-data'] = {
			schema: {
				type: 'object',
				required: ['request'],
				properties: {
					request: {
						type: 'string',
						description: 'The JSON request, without `attachments`.'
					}
				},
				additionalProperties: {
					type: 'string',
					contentMediaType: 'application/octet-stream',
					description: 'One file part per attachment key.'
				}
			},
			encoding: { request: { contentType: 'application/json' } }
		};
	return { required: true, content };
}

/** The schemas OpenAPI names once under `components`, by the object each is. */
const NAMED = new Map<Schema, string>([
	[failure, 'Failure'],
	[diagnostic, 'Diagnostic']
]);

/** `value` with each named schema in it, but the definitions themselves, as a `$ref`. */
function referenced(value: unknown, top?: Schema): unknown {
	if (typeof value !== 'object' || value === null) return value;
	const name = NAMED.get(value as Schema);
	if (name !== undefined && value !== top) return { $ref: `#/components/schemas/${name}` };
	if (Array.isArray(value)) return value.map((v) => referenced(v));
	return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, referenced(v)]));
}

const DEFS = '#/$defs/';

/**
 * Each served quill's authoring schema as OpenAPI components: the quill's own under its name,
 * and each of its `$defs` beside it as `<name>.<def>`, with every `#/$defs/` pointer moved to
 * match, since a pointer into the document root would resolve against the OpenAPI document.
 */
function quillComponents(quills: readonly Served[]): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const { name, schema } of quills) {
		const moved = (value: unknown): unknown => {
			if (typeof value !== 'object' || value === null) return value;
			if (Array.isArray(value)) return value.map(moved);
			return Object.fromEntries(
				Object.entries(value).map(([k, v]) => [
					k,
					k === '$ref' && typeof v === 'string' && v.startsWith(DEFS)
						? `#/components/schemas/${name}.${v.slice(DEFS.length)}`
						: moved(v)
				])
			);
		};
		const { $schema: _dialect, $defs, ...own } = schema;
		out[name] = moved(own);
		for (const [def, body] of Object.entries(($defs ?? {}) as Record<string, unknown>))
			out[`${name}.${def}`] = moved(body);
	}
	return out;
}

/** What the OpenAPI document calls the API: the app's name and description. */
export interface Titled {
	name: string;
	description?: string;
}

/** The OpenAPI 3.1 document, read off `OPERATIONS`, with each of `quills` as a component. */
export function openapi(
	version: string,
	site?: Titled,
	sample?: Sample,
	quills: readonly Served[] = []
): Record<string, unknown> {
	const paths: Record<string, Record<string, unknown>> = {};
	for (const op of OPERATIONS) {
		const entry: Record<string, unknown> = {
			operationId: op.name,
			description: op.description,
			...(op.method === 'GET'
				? {
						parameters: op.path.includes('{ref}')
							? [
									{
										name: 'ref',
										in: 'path',
										required: true,
										schema: reference,
										...(sample === undefined ? {} : { example: sample.ref })
									}
								]
							: []
					}
				: { parameters: queryParameters(op), requestBody: requestBody(op, sample, quills) }),
			responses: responses(op)
		};
		paths[op.path] = { [op.method.toLowerCase()]: entry };
	}
	paths['/healthz'] = {
		get: {
			operationId: 'health',
			description: 'Whether a render process is ready.',
			responses: {
				'200': { description: 'Ready.', content: { 'application/json': { schema: health } } },
				'503': {
					description: 'No render process is ready.',
					content: { 'application/json': { schema: health } }
				}
			}
		}
	};
	return {
		openapi: '3.1.0',
		info: {
			title: site?.name ?? 'quillmark serve',
			version,
			description: [
				site?.description,
				'A `200` from `validate_document` is a verdict, `ok` true or false; a `4xx` means the request could not be judged. Every failure is one envelope with a `serve::` code.',
				quills.length === 0
					? undefined
					: `Each quill served has its authoring document under \`components.schemas\`, named by the quill, for its newest version: ${quills.map((q) => `\`${q.name}\``).join(', ')}. \`get_quill\` answers the same schema for any version.`
			]
				.filter((line) => line !== undefined)
				.join('\n\n')
		},
		paths: referenced(paths),
		components: {
			schemas: {
				...Object.fromEntries(
					[...NAMED].map(([schema, name]) => [name, referenced(schema, schema)])
				),
				...quillComponents(quills)
			}
		}
	};
}

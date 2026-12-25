/**
 * The subset of JSON Schema (draft 2020-12) the operations' schemas are written in, and a check
 * of a value against one. The same schemas are published in the OpenAPI document, refuse a
 * request's body, and hold the suite's responses, so the three cannot disagree.
 */

export interface Schema {
	type?: Kind | Kind[];
	description?: string;
	properties?: Record<string, Schema>;
	required?: string[];
	additionalProperties?: boolean | Schema;
	items?: Schema;
	enum?: unknown[];
	const?: unknown;
	anyOf?: Schema[];
	minimum?: number;
	maximum?: number;
	minLength?: number;
	minItems?: number;
	pattern?: string;
	format?: string;
	contentMediaType?: string;
	/** A schema the engine supplies at runtime, such as a quill's authoring schema. */
	$comment?: string;
}

type Kind = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'null';

function kindOf(value: unknown): Kind {
	if (value === null) return 'null';
	if (Array.isArray(value)) return 'array';
	if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
	return typeof value as Kind;
}

const admits = (want: Kind, got: Kind): boolean =>
	want === got || (want === 'number' && got === 'integer');

/** What is wrong with `value` against `schema`, each as `<path>: <what>`; empty when nothing. */
export function violations(schema: Schema, value: unknown, at = '$'): string[] {
	const out: string[] = [];
	const got = kindOf(value);
	if (schema.type !== undefined) {
		const wants = Array.isArray(schema.type) ? schema.type : [schema.type];
		if (!wants.some((w) => admits(w, got)))
			return [`${at}: is ${got}, where ${wants.join(' or ')} is wanted`];
	}
	if (schema.enum !== undefined && !schema.enum.includes(value))
		out.push(`${at}: is not one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`);
	if (schema.const !== undefined && value !== schema.const)
		out.push(`${at}: is not ${JSON.stringify(schema.const)}`);
	if (
		schema.anyOf !== undefined &&
		!schema.anyOf.some((s) => violations(s, value, at).length === 0)
	)
		out.push(`${at}: matches none of its shapes`);
	if (got === 'string') {
		const text = value as string;
		if (schema.minLength !== undefined && text.length < schema.minLength)
			out.push(`${at}: is shorter than ${schema.minLength}`);
		if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(text))
			out.push(`${at}: does not match ${schema.pattern}`);
	}
	if (got === 'integer' || got === 'number') {
		const n = value as number;
		if (schema.minimum !== undefined && n < schema.minimum)
			out.push(`${at}: is below ${schema.minimum}`);
		if (schema.maximum !== undefined && n > schema.maximum)
			out.push(`${at}: is above ${schema.maximum}`);
	}
	if (got === 'array') {
		const items = value as unknown[];
		if (schema.minItems !== undefined && items.length < schema.minItems)
			out.push(`${at}: holds fewer than ${schema.minItems}`);
		if (schema.items !== undefined)
			items.forEach((item, i) => out.push(...violations(schema.items!, item, `${at}[${i}]`)));
	}
	if (got === 'object') {
		const object = value as Record<string, unknown>;
		for (const key of schema.required ?? [])
			if (!(key in object) || object[key] === undefined) out.push(`${at}.${key}: is missing`);
		for (const [key, v] of Object.entries(object)) {
			if (v === undefined) continue;
			const own = schema.properties?.[key];
			if (own !== undefined) out.push(...violations(own, v, `${at}.${key}`));
			else if (schema.additionalProperties === false) out.push(`${at}.${key}: is not a key here`);
			else if (typeof schema.additionalProperties === 'object')
				out.push(...violations(schema.additionalProperties, v, `${at}.${key}`));
		}
	}
	return out;
}

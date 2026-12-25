/**
 * The MCP face: each operation but the render as a tool, under the operation's own name,
 * description and input schema, answering what its route answers as JSON text. A server is made
 * for each request and keeps nothing after it.
 */

import { Server, createMcpHandler, type Tool } from '@modelcontextprotocol/server';
import type { Operation } from './contract.js';
import type { Answer } from './operations.js';

export interface McpOptions {
	name: string;
	version: string;
	/** The operations offered as tools. */
	tools: readonly Operation[];
	/** A tool called: the operation's answer to `input`. */
	call: (op: Operation, input: Record<string, unknown>) => Promise<Answer>;
}

/** One MCP request answered, in either the 2025 or the 2026 form of the protocol. */
export async function mcpAnswer(request: Request, options: McpOptions): Promise<Answer> {
	const { name, version, tools, call } = options;
	const handler = createMcpHandler(
		() => {
			const server = new Server({ name, version }, { capabilities: { tools: {} } });
			server.setRequestHandler('tools/list', async () => ({
				tools: tools.map((op) => ({
					name: op.name,
					description: op.description,
					inputSchema: op.input as Tool['inputSchema'],
					annotations: { readOnlyHint: true, openWorldHint: false }
				}))
			}));
			server.setRequestHandler('tools/call', async ({ params }) => {
				const op = tools.find((o) => o.name === params.name);
				const answer =
					op === undefined
						? { status: 404, body: `no tool ${params.name}` }
						: await call(op, params.arguments ?? {});
				return {
					content: [{ type: 'text', text: JSON.stringify(answer.body) }],
					...(answer.status === 200 ? {} : { isError: true })
				};
			});
			return server;
		},
		// `bodyOf` has held the body to its limit already.
		{ maxRequestBodySize: Number.MAX_SAFE_INTEGER }
	);
	const response = await handler.fetch(request);
	return {
		status: response.status,
		body: undefined,
		bytes: {
			data: new Uint8Array(await response.arrayBuffer()),
			mimeType: response.headers.get('content-type') ?? 'application/json'
		}
	};
}

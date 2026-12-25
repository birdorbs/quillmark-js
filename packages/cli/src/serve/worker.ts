/**
 * One child of `serve`'s pool: the engine, the font suite and the served quiver, taking one
 * job at a time over IPC. It says it is ready only once the render build is instantiated, so a
 * job never waits on a cold start, and it reports its memory after each job, since WASM memory
 * only grows (INVARIANTS §"The app").
 */

import { loadSuite } from '@quillmark/fonts/node';
import { fromBuiltDir } from '@quillmark/quiver/node';
import {
	linkDocument,
	renderDocument,
	validateDocument,
	type Answer,
	type Context
} from './operations.js';

export interface Job {
	id: number;
	op: 'validate_document' | 'render_document' | 'link_document';
	input: unknown;
	json: boolean;
}

export type FromWorker =
	{ ready: true } | { failed: string } | { id: number; answer: Answer; rss: number };

const send = (message: FromWorker): void => void process.send!(message);

async function start(dir: string): Promise<Context> {
	const { init, Engine, isQuillmarkError } = await import('@quillmark/wasm');
	const core = await init();
	const [quiver, fonts] = await Promise.all([fromBuiltDir(dir), loadSuite()]);
	const engine = new Engine({ fonts });
	// Loading a quill instantiates the render build. One that does not load is the API's to
	// refuse, not this child's to fail on, so the next one is tried.
	for (const name of quiver.quillNames())
		try {
			await engine.load(await quiver.getQuill(name));
			break;
		} catch {
			continue;
		}
	return {
		engine,
		quiver,
		isQuillmarkError,
		parse: (markdown) => core.Document.parse(markdown),
		fromStored: (stored) => core.Document.fromStored(stored)
	};
}

const dir = process.argv[2];
if (dir === undefined || process.send === undefined) {
	console.error('quillmark: the worker is started by serve, with the quiver it serves');
	process.exit(2);
}

start(dir).then(
	(ctx) => {
		process.on('message', (job: Job) => {
			const run =
				job.op === 'validate_document'
					? validateDocument(ctx, job.input as never)
					: job.op === 'link_document'
						? linkDocument(ctx, job.input as never)
						: renderDocument(ctx, job.input as never, { json: job.json });
			void run.then((answer) => {
				send({ id: job.id, answer, rss: process.memoryUsage().rss });
				if (answer.trapped) process.exit(1);
			});
		});
		send({ ready: true });
	},
	(err: unknown) => {
		send({ failed: err instanceof Error ? err.message : String(err) });
		process.exit(1);
	}
);

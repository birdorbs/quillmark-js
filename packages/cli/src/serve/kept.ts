/**
 * The documents `validate_document` keeps for a person to open, in this process's memory and
 * nowhere else (INVARIANTS §"A link names a document the server holds for a day").
 */

import { randomBytes } from 'node:crypto';

/** How long a link opens. */
export const KEPT_MS = 24 * 60 * 60 * 1000;

/** What the kept documents and their images may hold together. */
export const KEPT_BYTES = 256 * 1024 * 1024;

export interface KeptDocument {
	/** `Document.toStored()`. */
	stored: string;
	/** By the key the stored document names each by. */
	images: Record<string, Uint8Array>;
}

/** Where they are held. Both methods are asynchronous, so a store outside the process fits. */
export class KeptDocuments {
	/** Oldest first, as a `Map` lists what it was given. */
	readonly #held = new Map<string, { doc: KeptDocument; bytes: number; until: number }>();
	#bytes = 0;

	constructor(
		private readonly limit = KEPT_BYTES,
		private readonly now: () => number = Date.now
	) {}

	/** Keep `doc`, the oldest going to make room, and answer the id its link names. */
	async keep(doc: KeptDocument): Promise<string> {
		const id = randomBytes(16).toString('base64url');
		// A string in memory takes at most two bytes a character.
		const bytes = Object.values(doc.images).reduce((n, b) => n + b.length, doc.stored.length * 2);
		this.#held.set(id, { doc, bytes, until: this.now() + KEPT_MS });
		this.#bytes += bytes;
		for (const [oldest, { until }] of this.#held) {
			if (this.#bytes <= this.limit && until > this.now()) break;
			this.#drop(oldest);
		}
		return id;
	}

	async get(id: string): Promise<KeptDocument | undefined> {
		const held = this.#held.get(id);
		if (held === undefined) return undefined;
		if (held.until > this.now()) return held.doc;
		this.#drop(id);
		return undefined;
	}

	#drop(id: string): void {
		this.#bytes -= this.#held.get(id)?.bytes ?? 0;
		this.#held.delete(id);
	}
}

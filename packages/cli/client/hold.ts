// One tab edits a kept document at a time: the tab holding its Web Lock autosaves, and any
// other tab showing it is read only until it takes the lock.

export interface Hold {
	/** Give the lock back, as when the tab opens another document. */
	release(): void;
}

/**
 * Take the lock on `id`, or steal it from the tab holding it. Resolves to the hold, or to
 * undefined where another tab holds it and `steal` is off. `onLost` runs once if another
 * tab steals it later.
 */
export function hold(id: string, steal: boolean, onLost: () => void): Promise<Hold | undefined> {
	const locks = navigator.locks;
	if (!locks) return Promise.resolve({ release() {} });
	return new Promise((resolve) => {
		let release!: () => void;
		const held = new Promise<void>((r) => (release = r));
		let released = false;
		locks
			.request(
				`quillmark.document:${id}`,
				steal ? { steal: true } : { ifAvailable: true },
				(lock) => {
					if (!lock) {
						resolve(undefined);
						return;
					}
					resolve({
						release() {
							released = true;
							release();
						}
					});
					return held;
				}
			)
			.catch(() => {
				if (!released) onLost();
			});
	});
}

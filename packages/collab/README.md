# @quillmark/collab

Several people editing one [Quillmark](https://quillmark.dev/) document at once, over [Yjs](https://yjs.dev). Each person's browser keeps its own `Document`, and this package keeps those copies in step through a shared log of changes.

You supply the log. `localLog` is included and joins the tabs of **one browser only**, which is enough to try it. For people on different machines, you write one over your own server and database, as the last section says.

## Install

```sh
npm install @quillmark/collab yjs @quillmark/wasm
```

## Join a room

```ts
import { joinSession, localLog } from '@quillmark/collab';

const session = await joinSession({
	log: localLog({ room: 'memo-42' }),
	quill,
	initial: () => quill.seedDocument(), // read only when the room is new
	onRemote(change) {
		editor.applyCardOps(change.cards);
		if (change.fields.length) editor.refresh();
		for (const { addr, delta } of change.content)
			editor.applyExternal(session.doc.pathFor(addr), delta);
	},
	onEnded: (lost) => rejoin(lost)
});
```

Mount [`@quillmark/svelte`](../svelte)'s editor over `session.doc`, and push each edit once it lands:

```svelte
<VisualEditor
	bind:this={editor}
	doc={session.doc}
	{quill}
	onChange={(change) => {
		for (const addr of session.push(change.op)) editor.applyExternal(session.doc.pathFor(addr));
	}}
/>
```

- **On a workspace**, also call `ws.wrote()` at the end of `onRemote`, so the page redraws.
- **When you close**, await `session.leave()`, which saves, then free `session.doc`.
- **`onEnded`** means this client is out of the room. `lost` says an edit made here may not have reached the others.
- **`QuillMismatch`** is thrown when the room's document uses another quill. It names that quill.

With a form of your own instead of the editor, read the values again in `onRemote` and push after each write:

```ts
quill.writer(session.doc).set('subject', value);
session.push();
```

## Store the room on a server

Implement the `SessionLog` interface, whose members say what each one does. The clients cannot be trusted with these, so your server must:

- set each entry's author from the signed-in caller, and refuse a reader's append
- limit the size of an update, and refuse one from Yjs client id `0`
- call `admits` before it keeps an update, and answer `'refused'` when it fails, or one bad update locks everyone out of the room
- name a leader in `since`, from the clients present

`checkServerStore`, from `@quillmark/collab/conformance`, runs these checks against your store and returns what failed.

[INVARIANTS](prose/INVARIANTS.md) has the reasons.

---

Pre-1.0: any release can change the API. [What that means](https://quillmark.dev/getting-started/why/#stability).

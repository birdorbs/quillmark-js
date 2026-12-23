# @quillmark/collab invariants

The rules a change to `@quillmark/collab` must keep, the reason behind each, and the designs already weighed and rejected. The session is walked through in the [README](../README.md), and the session and the binding are documented in tsdoc; the Y shape is `src/shape.ts` and the `SessionLog` contract `src/session.ts`. A rule belongs here only if a capable reader of the code would plausibly break it, and a change that breaks one updates this page in the same commit, with the new reason.

## The model

Each client keeps its own WASM `Document`, and `bindDocument` keeps it equal to a shared Yjs state in both directions. A session is one stretch of live editing over the saved Document, carried by a log of Y updates. The saved Document (`doc.toStored()`) stays the record; the Y state lasts one session.

**Every merge is this package's.** Quillmark core is single-writer and refuses a write whose base has moved (`edit::stale_base`), so concurrent writers merge here, in Y, and the Document takes the merged value through `replace`. Rejected: a merge in core, which would need a history core does not keep.

## Invariants

- **I1** Within a session the Y state is the truth. A Document's synced content is `project(y)`, a pure function, so two clients holding one Y state hold one Document. Two valid edits can merge into a state no single edit makes; the projection reads it through the store's `repair`, which is total and deterministic. A repair that inserts is written back only by the session's leader.
- **I2** A local commit is written to Y as the fewest operations that make Y project to the Document's value (`write.ts`), never as a whole-value replace.
- **I3** Identity lives in Y, positions are derived. Blocks, containers and islands carry their content ids; an item's number is computed, so two clients inserting into one list never fight over a number.
- **I4** An island slot the edit kept is never deleted and re-inserted. Ids two clients mint at once are told apart by `repair`, the first in text order keeping the id.
- **I5** A session has one seed, stored with its epoch when it opens, and every client starts from it. The seed is written by client id 0 with ids minted from it, so the same Document seeds the same bytes.
- **I6** After every transaction the projection of each content root equals the Document's value for that field.
- **I7** Updates from two sessions never meet: every log entry belongs to one epoch, and a client applies only entries of the epoch it joined.
- **I8** Seeding a Document and projecting it back is lossless for everything that has a Y form.

## The Y form

**What has no Y form is carried by the saved Document alone**: anchors, the rest of `$ext`, `$seed` overlays, payload comments and `x-` marks. Anchors survive remote changes because `replace` carries them. A field type that gains a Y form needs a round-trip test (I8).

**A card's Y id lasts one session; its `$id` is synced.** Two clients that place a card at once mint one `$id` for two cards, and every client gives the first the claim and re-keys the second.

**A card operation is passed to `push`, never inferred.** A diff of the card list cannot tell a move from a remove and an insert, nor an insert from an append.

**A record is read whole or as its default.** A peer controls every Y attribute it writes, so the projection is total over what Y can hold: a block's path that is not a JSON array of strings reads as the root, a kind that is not a JSON object naming one, or one `repair` refuses, as a paragraph, an id that is not a string as none, for `repair` to mint, a link or font that is not a string as no mark, a slot whose content `repair` refuses as an empty paragraph, and a container or island it refuses as absent, its slot with it. What is no record at all is absent too: an embed that is not a map, a slot character with none behind it, a shared type or a value JSON has no form of where a value should be, and an entry of `$cards` or a card map's key that is not shaped as a name, which could otherwise name a root of another type and throw in every client that reads it. Each default is a function of the record alone, so every peer reads one value from one state (I1), and the next write over the record replaces it. Rejected: holding a field that will not project, which freezes each peer at whatever value it held when the record arrived, and stops the binding for a card that arrives with one; healing a held field on the next local write, which leaves peers apart until someone edits it; and inserting such a card with the field held, which keeps the freeze.

**A refusal reverts nobody.** A remote value the Document refuses leaves its field held, and pushes write nothing there. A refused card-list change stops the binding (`Diverged`), as does any other throw out of a remote change, since every later change would build on a list the Document does not hold, so a store refuses an update that would stop a following Document, or that is no update (`admits`), and the room stays joinable. Rejected: ending the epoch at a join that diverges, which drops every edit after the last save.

## Sessions

**An epoch holds one seed.** A session opens with its seed and quill reference in one write, and a client on another version of the quill is refused (`QuillMismatch`).

**An update that never reaches the log ends the session** (`onEnded(lost)`), since every later update builds on it. Appends are retried freely, because applying an update twice changes nothing. An append still unanswered as the session ends counts as lost: a false alarm costs a look, and a loss reported as none costs the edit. Rejected: waiting for the answer, which leaves the host's reader typing into a session that takes nothing.

**An entry that is no update is passed over, alone.** Every client skips the same bytes, so they still agree; dropping the batch it came in, or refusing the join, loses the edits beside it. A store reads it the same way: `admits` follows the log past it, and `localLog` merges nothing over it, since a store that stops at it takes no edit after it.

**A save covers or is dropped.** A store keeps a save only when it covers the held one, so a stale tab never overwrites a newer save, and a client holding a remote value its Document refused does not save. A client saves only what the log has taken: a save holding an edit the log then refuses would leave the record past the session every other client is in.

**Ending is decided by the lease and the save, never by a disconnect**, which a stateless store cannot see.

**A server store holds what a browser cannot be trusted to.** It sets an entry's `author` from the caller's identity, refuses appends from readers, bounds update size, refuses client id 0 and an update `admits` fails, with the append, its epoch check and count in one transaction. `checkServerStore` (`@quillmark/collab/conformance`) checks a store against the protocol. `localLog` has no transactions, so two tabs opening at once each write a session and the later stands.

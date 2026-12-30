# Changelog

`@quillmark/collab`. An entry is written into `## Unreleased` by the change that earns it; a release promotes that body to its own version section.

## Unreleased

For Quillmark 0.157, which it now requires.

**The document's bibliography syncs as text**, so two people adding works at once both keep theirs. A change to it reaches `RemoteChange` as the document card's.

**A card's label syncs**, the last of two written at once standing. A change to it reaches `RemoteChange` as its card's, under `fields`.

**Every client in a room upgrades together.** A client of an earlier version does not show or keep the bibliography or the card labels a newer one writes.

## v0.12.0 - 2026-12-27

For Quillmark 0.156, which it now requires.

**The document card's place in a `RemoteChange` is `'document'`**, where it was `'main'`. A room's log keeps its form, so an open room carries over. Everyone in a room needs the quill under one name and version, so keep a quill's version when you rename its `main:`.

A room opened from a document last saved by Quillmark 0.154 or earlier writes in the titles it left to its quill's default.

## v0.11.0 - 2026-12-26

For Quillmark 0.155, which it now requires.

**A card's title syncs as text**, so two people typing in one title both keep their words, where the last to write replaced the other's. The name kept in `$ext.editor.title` no longer syncs.

**Every client in a room upgrades together.** A client of an earlier version does not show or keep the titles a newer one writes. A room made before keeps its fields and cards; the card names it held in `$ext.editor.title` stay behind.

## v0.10.1 - 2026-12-24

**`leave()` waits for what is typed while it saves.** An edit still queued for the log as the last save landed was dropped without a word.

**`localLog` with no room to compact goes on.** An append whose entry was stored but whose compaction found the storage full was reported as failed, written again on each retry, and ended the session as lost.

**A save waits for the log.** A save made while an edit was on its way stored the edit, and where the log then refused it or the session ended, the saved Document held what no other client had. `save()` now answers once the log has taken every edit made before it, or `false` where the session ends first.

**A refused value goes with its card.** Removing a card that held a remote value the Document refused left the binding holding it, so the client never saved again.

**`onEnded(lost)` says `true` for an edit still on its way.** A session that closed while an edit was queued or its append unanswered reported nothing lost, so a host that rejoined on `false` dropped the edit without a word.

**A malformed update no longer freezes a room or splits it.** An embed that is not a map, a shared type or a big integer where a value should be, a `$cards` entry or a field key that names another root, and values among a field's characters each made every client throw, or hold a different document. Each now reads as absent and the next edit over it replaces it. A log entry that is not a Yjs update is passed over by itself, where it took the entries read with it and refused every later join. A room that holds one still takes edits: `admits` reads past it as a client does, where it refused every later update, and `localLog` leaves a log it cannot merge uncompacted, where every append past `compactAt` threw. `admits` answers `false` for such bytes rather than throwing, and any throw while following a remote change ends the session as `Diverged` rather than leaving it stuck.

## v0.10.0 - 2026-12-17

**`admits` says whether a session can take an update, and a store refuses one it fails.** An entry whose card list no Document accepts made every later join of its room reject with `Diverged`; a server store that calls `admits` in its append transaction refuses such an update with `'refused'`, a new `Appended` value, and `localLog` does the same when given the room's `quill`. The client whose append is refused ends with `onEnded(true)` and rejoins. A room that already holds such an entry stays unjoinable until its epoch is ended.

## v0.9.1 - 2026-12-05

A binding reads a content record no binding writes as its default rather than holding the field: a block path that does not parse as the root, a block kind that does not as a paragraph, a slot that is not content as an empty paragraph, and a container or island that is not one as absent. Every peer then holds one value for the field, and a card that arrives with such a record no longer stops the binding with `Diverged`.

A binding takes the block ids and codec the Y state holds for a card body or a content field, where it wrote its own back. Two peers that came to hold different ids for one block, through a block id that is not a string or that another block holds, no longer trade updates without end.

## v0.9.0 - 2026-12-03

**Breaking:** the engine peer is `@quillmark/wasm` 0.147 or later, in place of `quillmark`, which on npm is now the CLI. Install `@quillmark/wasm` and import the engine's types from it.

## v0.8.0 - 2026-12-01

**Breaking: the engine peer is `quillmark` 0.144 or later, in place of `@quillmark/wasm`.** The engine publishes under the name it carries on crates.io and PyPI, and `@quillmark/wasm` receives no release past 0.143. Install `quillmark` and import from it; a host holding both names holds two copies, whose handles each refuses from the other.

## v0.7.0 - 2026-11-29

**Breaking: `@quillmark/wasm` 0.142 or later.** The peer floor moves from 0.140 because a binding reads a card's `$id` with `doc.cardId`, where it serialized the card.

**Breaking: `SessionLog` drops `checkpoint`, `checkpoints`, `keepVersion` and `versions`, and `Session` drops `snapshot` and `apply`.** They served the server-side writes from a revision and named versions, which no release exported and nothing called; that code is gone, with the `Checkpoint` and `Version` types. `checkServerStore` no longer checks a store for checkpoints or versions, and a store may drop the four methods. `AppendOpts` drops `after` and `key`, and `Appended` drops `'moved'` and `'duplicate'`, which only those writes used; `checkServerStore` no longer checks a conditional or keyed append.

A binding reads `quill.schema` once rather than per card on every push and pull, and `localLog` reads its stored updates on an append only when the log has grown past `compactAt`.

A join whose first pull diverges rejects with `Diverged`, where it rejected with a `ReferenceError`, and frees the Document and Y.Doc it made; `onEnded` is not called for it.

A join whose store refuses to open the session frees the probe Document it read the stored quill from.

## v0.6.0 - 2026-11-24

**Breaking: the package exports the session and nothing under it.** The entry carries `joinSession`, `localLog`, `QuillMismatch` and the types they name; `bindDocument`, `cardOps`, `seedDocument`, `init`, `writeFrom`, `changesSince`, `projectDocument`, `deltaOf`, `readLog`, `writeLog`, `readVersion`, `saveVersion`, `restoreVersion`, `Diverged` and `Unwritable` are gone from it, with the `BindDocumentOpts`, `Change`, `ForkOpts`, `WriteFromOpts`, `Written`, `LogRead`, `LogWrite`, `ReadLogOpts`, `RestoreVersionOpts`, `Revision`, `VersionOpts` and `WriteLogOpts` types. `checkServerStore` stays on `/conformance`.

## v0.5.0 - 2026-11-21

**The `@quillmark/wasm` peer floor is `>=0.140.0-0`.** A card's field order is read off its kind's schema on `quill.schema` beside `main`, where it was read off `quill.schema.card_kinds` (Quillmark's 0.139 → 0.140 migration).

## v0.4.0 - 2026-11-14

**Held writes are removed.** `writeFrom` and `writeLog` no longer take `hold`, and `Written` and `writeLog`'s answer no longer carry `held`; `writeHeld`, `heldState` and the `Held`, `HeldText`, `HeldValue`, `HeldCard`, `HeldPosition`, `HeldState` and `HeldOpts` types are gone. A write from a revision is written whole, and `conflicts` lists where it meets a change made since, as with `hold: 'none'`. A host that lets a reader take part of an answer draws it as proposals in the editor (`@quillmark/svelte`'s review layer) instead.

## v0.3.0 - 2026-11-06

**A write from a revision is compared and written word by word.** `writeFrom` reports a conflict only where the edit and a change made since touch the same words, compared as Y holds them, marks, block records, containers and islands included; `scope: 'line'` keeps the comparison by line. The update replaces whole words, so two words an edit changed far apart in a line are two splices and what was typed between them stays, and a word it replaced leaves no letter for a concurrent edit to land beside. `writeLog` compares by word too.

**`writeFrom` holds back what meets a change and writes the rest.** `hold: 'hunk'` holds each line of the edit that meets a change made since and writes every other one in the same update; `hold: 'field'` holds each such field; a whole-value field is held whole, and so is everything the edit did to a card one side removed, moved or retyped while the other changed it, so a removal never deletes what someone typed and a move never brings back a card someone removed. `Written.held` lists each held part, a `HeldText`, `HeldValue` or `HeldCard`, with its text, value or card as the edit read it, as it stood when held and as the edit wrote it, in the authoring form. A held part is plain JSON, its lines placed by Y relative positions in their JSON form on the line breaks around them, and belongs to the session it was made in. `heldState(held, { history, quill, doc })` reads a held part as `open`, `edited`, `matched` or `gone`, and `writeHeld(held, { history, quill, doc })` writes it over the lines its span covers now, leaving every other line, or writes the held value or card. An edit runs a second time when part of it is held, and one that makes another change the second time is refused with `Unwritable`. `hold: 'none'` is the default and reports conflicts as before, two removals of one card no longer among them. `writeLog` takes `hold` and `scope` too and answers its held parts, for a client of the session to write with `writeHeld`.

**No plain-text roots.** A field is a content root or a value in its card's map; the plain-text root an earlier version wrote for a `text` field is no longer read or written, and a Y state that holds one is read as holding no value there. `writeHeld` and `writeFrom`'s holds work on content alone.

**`Change` names a card by `$id`.** Each change to a composable card carries `id`, its `$id`, beside its index.

**`writeFrom` reads less.** The history's projection is kept for the snapshot it was made at, so the writes of one answer read it once, and the update is checked against a fresh projection only when the session holds a refused value. One call writing five fields costs about what one field did.

**`onHolding`.** `bindDocument` takes `onHolding(holding)`, called when a remote value the Document refused starts or stops being held, so a host that saves the Document waits. A refused value removed from Y is no longer held.

**`deltaOf`** is exported: the `Delta` a write's receipt makes, as `onRemote` reports it.

**On `@quillmark/wasm` 0.135.** The peer range is `>=0.135.0-0`. `Delta` is this package's own, exported beside `RemoteChange`, and `onRemote`'s delta for a revised field is the text change the Document's `replace` answers in its receipt, so a caret maps through exactly what the write did, a repair's insertion included. A `text` field's plain codec rides Y as `qm:codec` in its root's `#block0` record, so it lands on every client as plain content. A card's `$id` rides Y on its card map: the first valid claim in `$cards` order holds it, a card with none takes its Y name, and the resolved id is written back, so two cards placed at once take one id each, the same on every client. A Y state an earlier version wrote carries no `$id`, and its cards take their Y names.

**The writer keeps a block's `\n` with its block, and places a lone insertion where it was typed.** A line is kept only where its text and the id of the block its `\n` opens both match, and a `\n` matches only the `\n` of the same block, so Enter at the start of a block another client re-kinds leaves that kind on the text rather than on the new empty block. An insertion with no deletion is written as far left as the text allows, so "the big " typed before "the cat" while another client deletes "the cat" converges to `"see the big "` and not `"see big the "`.

**A field's Y form follows its value, not the card's kind.** A content value stays in its root under `@f` through a retype to a kind that does not declare `f`, so an edit to that root racing the retype lands on every client instead of being dropped with the root (fuzz seed 249). The fuzz now asserts that every content root Y holds equals the Document's value for it.

**The session's leader writes back a repair that inserts, and the store elects it.** A mend `repair` makes by inserting (a split block's `\n` and record, the space a heading's hard break becomes, a missing cell's empty slot) is read through `repair` on every client and written back by one, the leader `since` names from the clients present, so it lands once and the state stops needing it. A client's edit to such a field writes its own change, and each block the repair mended that the edit left alone stays as Y holds it, so two clients editing after such a merge no longer write the repair twice. `touch(epoch, client)` takes the toucher's Y client id; `since` answers `leader`; `bindDocument` takes a required `leader`, `true` for a binding alone on its `Y.Doc`, and `binding.leader` follows the election, a binding made leader writing back what it reads then; `session.leader` says whether this client leads. `localLog` elects the lowest client id touched within its `lease`, so a tab that closes hands the lead on once its touch lapses.

**`author` names who an entry is by.** `AppendOpts.author`, `JoinSessionOpts.author`, `WriteLogOpts.author` and `session.apply(update, author)` replace `writer`, which now means only core's `quill.writer(doc)`.

**Checkpoints are required, and a revision nobody checkpointed is stale.** `SessionLog.checkpoint` and `checkpoints` keep a state by its entry count and snapshot for the life of its epoch; `readLog` and `writeLog` keep one for every revision they hand out, so compaction never makes it stale. `upTo` is gone. `open(seed, quill)` takes the quill, and a session `writeLog` opens or finds under another version of it is refused with `QuillMismatch`.

**Named versions outlive their session.** `saveVersion({ log, quill, label })` keeps the Document as it stands as a `Version`, `{ label, stored, at }`, through `SessionLog.keepVersion`, and `versions()` lists them past every epoch. `readVersion` answers the Document last kept under a label, and `restoreVersion({ log, quill, label, author, key? })` writes the room back to it as one edit from the head.

**`checkServerStore`** from `@quillmark/collab/conformance` runs against a host's server store and answers what failed: an entry's author is the caller, a reader appends nothing, an update past the bound and one by client id 0 are refused, the leader is a client present, a checkpoint lasts its session and a version outlives it.

## v0.2.0 - 2026-11-02

Tagged and never published: the release's npm publish was refused. Its changes ship in the next published version.

**On the content model of `@quillmark/wasm` 0.134.1.** The peer range is `>=0.134.1-0 <0.135.0-0`. The Y shape follows the model: each `\n` carries its block's id, kind and container path, containers are records by id in `<root>#containers`, block 0's record sits in `<root>#block0`, and each island slot is its own key of the island's map. The projection reads a merged state through the store's `repair`, so two clients' concurrent edits that no single edit could make read as one valid value on every client. A remote value lands through `replace`, its card named by `$id`, and an id `replace` re-mints is written back to Y. `onRemote`'s delta counts UTF-16. A Y state an earlier version wrote carries no block ids or containers, so a host ends its open sessions before it upgrades, and the next one opens from the save.

**`init()`.** The binding's sync verbs read the core's free functions, so a host awaits `init()` from `@quillmark/collab` before `bindDocument`, `seedDocument`, `writeFrom` or `changesSince`. `joinSession`, `readLog` and `writeLog` await it themselves.

## v0.1.1 - 2026-11-02

Tagged and never published: the release's npm publish was refused. Its changes ship in the next published version.

**The `@quillmark/wasm` peer range stops below 0.134.0.** 0.134 removes `overwrite` and `reviseContent`, which a bound document calls, so a range admitting it installed a wasm the binding throws on at its first remote edit.

**Card operations from a whole-document revise.** `cardOps(from, count)` derives the card operations a `writeFrom` or `writeLog` edit returns from a `reviseDocument` receipt's `from`: the removals, then a move for each card outside the longest run both orders share, picked as `changesSince` picks it, and the inserts. A reorder, removal or insertion then keeps each card's identity, so what was typed into a moved card since stays in it, and the update moves exactly the cards the conflict check reads as moved. An alignment that names a card twice or past the list throws `RangeError`.

## v0.1.0 - 2026-10-30

**Live editing of one document by several clients.** `bindDocument` keeps a WASM `Document` equal to a shared Yjs state in both directions: every body and `richtext` field as text with its lines, containers, marks and islands, every `text` field as plain text, every other field as a value, and the card list, kinds and titles. `push(op)` writes a local commit; `onRemote` says what a remote one moved, with the text delta a host maps its caret through. `seedDocument` writes the update a session starts from, the same bytes on every client. `joinSession` runs a session over a `SessionLog`: the session opens with its seed and quill version in one write, every local update is appended, batched while an append is out and retried when one fails, every other client's is applied, each save carries the Y snapshot it reflects so a stale save is refused and a deletion is saved, a client holding a value its Document refused does not save, and a session nobody is in ends once saved so the next join starts afresh from the save. `localLog` is a `SessionLog` in `localStorage`, for every tab of one origin.

**Writes from a revision.** `writeFrom` makes an edit on the state a slow writer read and returns it as an update that merges with whatever was written since, written and compared by line, with the changes it made and the conflicts it meets; an edit the update cannot carry whole is refused with `Unwritable`. `changesSince` reads what moved between two states, cards matched by identity and text as hunks. An edit names any number of card operations. `session.snapshot()` names the state a writer reads, and `session.apply(update, writer)` applies such an edit under its writer. `readLog` and `writeLog` do the same through a `SessionLog` with no session joined, naming a state by a short `Revision`, `{ epoch, count, check }`, whose check refuses a count the writer did not read: the read changes nothing, and the write appends only while the log holds what its conflict check saw, once per `key`, ending a session nobody is in and opening one only when it has an edit to append. `SessionLog.append` takes the writer, the expected entry count and a key, and answers how it went; `since` reports the entry count, and `upTo` returns the first entries. `joinSession` takes the session's own writer.

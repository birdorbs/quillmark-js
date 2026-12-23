# @quillmark/svelte invariants

The rules a change to `@quillmark/svelte` must keep, the reason behind each, and the designs already weighed and rejected. What the package exports and how a host mounts it is the [README](../README.md); the theming contract is [THEMING.md](../THEMING.md); the document model, the WASM boundary and diagnostics are quillmark's (quillmark/INVARIANTS). A rule belongs here only if a capable reader of the code would plausibly break it, and a change that breaks one updates this page in the same commit, with the new reason.

## Core vs chrome

**The chrome is Svelte 5 throughout.** Every component compiles in runes mode, and where Svelte 5 names a successor to a Svelte 4 idiom, the code writes the successor. The compiler refuses half of the old forms and `check:svelte` the rest; the framework-free core is outside the rule and keeps its own listeners.

## Packaging

**The `@quillmark/wasm` API is not re-exported.** Package code and consumers import it from the peer directly, so every symbol has one import path (`check:deps`).

**`/preview` imports nothing editor-side, and stands alone.** Its audience (a viewer, a share page, a CI screenshot) is not editing, and a subpath guarantees what tree-shaking the root only hopes: the package is `sideEffects: true`, since its components import stylesheets, so a bundler keeps what the root reaches. It exports `init` and the shared types beside the surface, since a page that needed the root to open its session would pull the editor after all. `check:deps` holds the edge, the root among what it forbids.

## Styling

**Consumer CSS outranks the package without `!important`.** Every package selector is wrapped in `:where()` with no layer, whatever order a bundler emits the sheets in, and the promised root classes are drawn `:global(:where(…))`. `check:style` holds the zero rank on every class THEMING promises.

**The interior DOM is not contract**, so the surfaces can re-cut it. The contract is THEMING's dials and mounted root classes.

**Only the input is raised.** The editor is one page: a card starts under a rule and its title, and its labels, sections and body lie flat on the page's own tone. A box, brighter than the page and edged, means one thing, that a value is typed or picked there, so a reader finds what to fill in by looking. A shut section's pill is a fill with no edge and hugs its name, a thing to press. A list, a table and a matrix are one box each, with their rows as lines inside it, and a list with neither a row nor a line to type in is no box, only its add. Rejected: cards as planes, a tray per section, a tint per field and a vertical at every nesting level, each of which spent the same mark on structure and left the fields to be found by reading.

**Selected is tinted, never boxed.** In a body, what the next key acts on takes the accent held as a fill, and the fill fits the thing: an equation, a reference, a picture, a list item and a table's cells alike. Three marks are left to three other things: the ring to a control the keyboard is on, an edge to a box a value is typed in, and a hairline round a figure to how far its controls reach. Rejected: the ring round a selected node, which drew a full-width box across the text for an equation of five characters, over the box its TeX is typed in, and said "field" of both.

**A label's row is the label's.** What qualifies a field is said in its box, as "Optional" is, or heard and not drawn, as "(default)" is; Reset stands over the row's end and takes no width. Rejected: a tag after the label, which cut a label short on a phone where fields share a line.

**Structure is told by shape and never by a fainter copy of the same mark.** A card's rule runs the width of the page and a break in a body is a short centred one; a shut section is a pill and a heading in a body is bold on the text's own edge. Each mark has one meaning: a pill opens a section; a line down the column groups the rows it runs beside, and so stands by an open section and never a shut one; a solid triangle opens a row in place, on a record and a ticked item alike; and a stroked chevron opens a list to pick from. Rejected: a short line beside a shut section's name, since a line beside a single row annotates that row, as a quote's does in a body, and says nothing of opening; and a triangle before the name, a second mark where the pill already says it is pressed.

**One step in means "belongs to the name above".** A section's fields, an object's cells and the fields a choice unfolds all stand one `--_qm-nest` in, and the card's own fields and body stand on the column, so a field's edge says what it is part of and the text after an open section is not read as the section's. An open section's line runs down that step, a card holding one open at a time and its fields running past a phone's screen; an object's step is short and draws none.

**A pane scrolls down and never sideways.** The page is as wide as its pane, so nothing stands off to the side to be reached, and what is wider than the column, as a table is, scrolls in a box of its own that ends inside the pane. The pane takes no sideways bounce either, `overscroll-behavior` being `none` on that axis, and hides what passes its edge, so a construct that can grow wide brings its own scroller. Rejected: `overflow: auto` on both axes, under which a focus ring's reach or a table's padding let a finger drag the whole form off its labels and leave it there.

**A field is narrow only where another shares its row.** One with no neighbour takes the row whatever its type, in a card and in a record alike. Rejected: a width per type, which left an empty half that read as a missing field and drew two pickers in a column at two widths.

## The boundary

**Adding a construct upstream is a compile error here.** Block kinds, container kinds, mark types and island types are closed past their `x-` names, and each place that names a set names it against the boundary's own union (an exhaustive `switch`, a `satisfies`, a `Record` keyed by the union). Rejected: a literal check, which compiles unchanged against a widened union and silently drops the new member.

**One address crosses.** `Diagnostic.path`, `ContentHit.field` and `FieldRegion.field` are one canonical `DocPath`, so a diagnostic and a geometry address for one place join on equality. The package routes with `parseDocPath` and builds with `formatDocPath`. Rejected: a hand-rolled grammar.

**A content field is read through the schema, never raw.** A field can rest as a content object or as the authored string a transport-door load left, and the reader decodes by declared type at any depth, so the storage form is never the editor's business.

## The visual editor

**One section is open at a time in each card.** Opening another closes it, so the body under the sections stays near and a long form keeps the length of its longest part. The pressed header holds its place on the screen as the one above it shuts (`hold.ts`), because a press on what then stands under the finger would open a third. A shut section says nothing of what it holds but a mark, that an error or a proposal is under it.

**A card's controls never narrow its title past reading.** The title wraps in the width it has and the controls stay on its first line, all three of them at every width. Rejected: folding them into a menu on a phone, which hides two presses behind a third to save a title the line it wraps to. A title held at the top of a pane is cut to one line and says so with an ellipsis, and opens whole when the caret enters it. A title that is a field of the card carries the field's label; one the editor alone keeps carries none, and says beside it, under the pointer and the caret, that the page does not print it.

**Each content leaf is its own ProseMirror state, view, history and plugins**, and a Svelte tree renders the schema around them. Rejected: one PM document spanning the page, which would re-encode the document's schema tree as nodes and re-derive every address from tree position, through a serializer, a patched parser and a lossy fallback.

**Every payload naming a card carries its `cardId` beside its address**, because an address names a different card after a move. With no card handle in the document, the key list is the identity, so the editor owns structural mutation for the session.

**The editor writes ops at an address, never markdown and never a whole-document re-serialize.** A prose leaf lowers each transaction to a `Change` for `doc.apply`, so anchors move with their text; a scalar, an array or an object goes through the typed writer; structure goes through the card verbs.

**A number is saved as typed or refused.** Every character lands in a number field and the entry is judged when it settles, because a dropped character joins the digits around it into another number. A comma is a decimal point only where the entry cannot be read as thousands, since the decimal key of a comma locale's keypad types nothing else. Rejected: filtering keystrokes, which saved `2.5` as 25; reading `1,500` as either number; and asking the browser's locale, which stores one text as two numbers on two machines.

**A container the writer refuses stands as the field's draft.** An array or an object is written whole, so one bad cell refuses the edits beside it. The editor keeps the value it was refused, the field's controls read it, and the next commit that mends the field stores every edit since. A draft answers only for the stored value it was made over, so a write from elsewhere drops it. Rejected: storing the good cells without the bad one, which writes a value the reader never entered.

**An answer's undo leaves a field another writer has since changed.** ⌘Z reopens the item either way, but the value goes back only where the field still holds what the answer wrote, because the journal hears no write a host makes and putting the old value back over one loses it.

**A retype inserts the new card before removing the old**, so a refusal leaves the document as it was. The chrome offers no switch for a declared kind: a card's kind is fixed once it exists.

**One order, held by every surface: unregister, cancel, then free.** A continuation that crosses an `await tick()` asks the surface's `Lifespan` whether it still exists before acting, so a destroy that lands mid-flight cannot dispatch into a dead view.

**A warning draws only for a bibliography.** A warning is a note on completeness or on a render, no value its field cannot hold, and a page of them reads as a page of errors, so the host shows them. A `bibliography::*` warning is the exception: the text is pasted whole from another program and the engine alone reads it, so an entry it dropped shows nowhere else than a reference that stopped resolving.

**A host that changes the document says so.** The editor owns structural mutation, so a host that wrote the document itself re-reads one prose leaf, re-derives the card tree, or moves card keys through inserts, removes and moves so surviving cards keep their leaves and carets. A target the surface does not hold is a no-op reporting `target-unknown`.

**The preview shows a review from a projection, never from the document.** While items are open, `projectReview` writes every one the editor draws into a copy the host hands in, each as its Accept would write it: a field's value through the typed writer, a place inside one as the field's whole value with that place changed, a card at the place its preview stands, and a leaf's proposals from the plans it draws them from, written in one pass and planned again one at a time only where those passes do not make a document together. Nothing of it reaches the document, a leaf's state or history, the answer journal or a hook, so an item still enters nothing while it stands, and the host compiles the copy for its preview alone and frees it, everything that saves, shares or prints reading the document. The copy's card indexes and offsets are not the document's once a proposal adds or takes something out, so both bridge hops go through the projection's map, and a pick on what only the copy holds names the item that adds it. Rejected: writing the proposals into the document and taking them back on Dismiss, which a host saving the document on each edit stores, publishes and hands to collaborators before the reader answers, and which mixes the reader's typing with words nobody accepted in one history; and the host building the copy with the store's block verbs, which part from the leaf's plan inside a list (§"A proposal is drawn and taken from one plan").

## The codec

**The content is truth, PM is its projection, and edits are ops.** Encode projects the new PM doc back to content and asks the store's own `diff` for the `Change`. Ops rather than a replace, because a `Change` moves each anchor exactly as it moves its text. A whole-field diff rather than a step replay, because the codec then restates none of the store's rules about where a mark or an anchor lands. A block that a command deletes in one step and inserts in a later one takes its anchors with it (`landing`), since a step map alone reads a moved comment as a deleted one.

**The projection is total over the schema.** Every document the leaf's commands can reach projects to a valid `Content`; a projection the store refused would leave the leaf diverged from its field for the session. `tests/codec/roundtrip.test.ts` asserts it over the whole chain. What enters from outside the commands (typing, a paste, a drop, a table's cell) passes one text gate, `storeText`, which writes a character the store refuses as the nearest one it takes, and an island or an attribute read off markup is offered to the store itself (`stores`): a list of the store's rules restated here falls behind the store's.

**What a leaf edits beside, it keeps.** Each leaf's schema holds every construct its field's content can, or the leaf is held read-only (`fitsLeaf`): a heading's label and numbering and a figure's label ride their nodes with no control drawn for them, and a control over an attribute shows a value it does not offer rather than dropping it, since the first keystroke anywhere writes the whole projection back. A one-line field, a field of lines and a table cell hold equations and references because the store lets each hold them.

**A label has one holder.** A split and a pasted copy each carry the label they came from, and a reference to a label held twice names neither, so the copy lets go of it and the block that stood before the edit keeps it (`labels.ts`). A label the content already held twice stays: which holder the writer meant is not the editor's to guess.

**A label is minted by the first reference to its target, and no surface shows one to edit.** The pick that writes the reference writes the label in the same undo step, from the target's own words (`refs.ts`), and nothing renames it when they change. Rejected: a label field on a figure, which asks a writer to name a thing before anything refers to it; labelling each figure as it is made, which fills the markdown with names nothing uses; and following the caption, which breaks a reference written from another surface.

**An `@` that names nothing opens nothing.** A run with no match draws no menu and claims no key, so an address, a handle or a decorator types as text and Enter breaks the line. Rejected: an empty state saying so, which stands over a memo's every `@`.

**The chrome says nothing that trying it would.** A control is drawn only where it does something to what the selection is in, its name is its placeholder or its value and not a label beside one, and a thing at rest is its content alone. Rejected: the command beside each `/` row, once the query matches the name; a line of reference syntax under the panel, whose one reader has just typed it; a count of the bibliography's entries, which the `@` menu lists; a frame round every figure at rest; and a figure's width apart from its place, since a figure across the page's columns can only float.

**The bibliography is scanned to list it, never to judge it.** `bibEntries` answers for any text and drops only what it cannot read a key from; whether a key resolves is `ref::unresolved` and whether an entry is sound is `bibliography::*`, both the engine's. Rejected: marking a reference from the scan, which is wrong wherever the two readers part, and on each keystroke of a half-typed entry.

**A figure's caption joins nothing.** A figure is isolating, and no key carries text across the caption's edges, because a join there would turn a line of the figure into its caption or the caption into prose; Enter in the caption leaves the figure instead.

**A figure holds one thing.** It is one picture alone in its paragraph, one table or one code block, and its caption, and what it holds decides whether it is a figure, a table or a listing. A line written at its picture lands beside the figure, and an edit that leaves it around anything else takes the figure away and keeps its text (`figure.ts`). Rejected: several parts under one caption, laid out across, which a Quill's template prints by its own rules and the editor would have to draw.

**A reference is drawn by what it names, and never by a number.** The words are the `@` menu's, laid over the node as a decoration and read again as a caption, a heading or an entry changes, so nothing stored, copied or put on the node holds them. The plate alone decides whether a figure is "Fig. 1" or "Table I", and a number of the editor's own would be wrong wherever a quill counts another way. A key that names nothing keeps its markdown. Rejected: the markdown everywhere, which shows a writer a label nobody typed.

**An equation is drawn to be read, never to be judged.** KaTeX draws it, and its fonts, its spacing and its vocabulary are not the engine's: a command it does not know shows as its name where it stands, and TeX it cannot read as its source, with no word of an error, since the render may well take it, and `typst::unsupported_tex` alone says what the page cannot draw (`math.ts`). It loads with the first equation, so a memo never fetches it. Rejected: drawing through the engine, which holds a compile and the render build behind each keystroke; and native MathML from a smaller converter, which leaves brackets, roots and sums at their text size wherever the system has no math font, most Android phones among them.

**A reference is edited as the engine spells and reads it.** The panel's controls for a citation of one work, and its input for any other reference, each end in markdown the engine reads back as exactly one reference, or the commit is refused. The controls stand only where they hold everything the reference does, so no commit drops a word they do not show. Rejected: a reader or a writer of the syntax here, which falls behind the engine's.

**An applied commit leaves new block ids to the store.** A commit that lands as a change sends each block the store does not hold as a placeholder, and the nodes then take the ids the store holds, because the store does not mint an id it retired except on a write against the value it was minted on, which in practice is an undo: a writer naming a retired id, a model among them, is refused rather than landing on a stranger. The projection's own id for a new block is provisional, and a `replace` writes it as it stands.

**A minted island id continues the field's `isl-{n}` sequence**, never a UUID or a clock, because the id is part of the document's canonical bytes.

**The rectangle is an invariant with no error channel**, so every row and column op goes through one rectangularizing constructor. A ragged table would leave PM and the store disagreeing silently.

**A table cell edit is one `nested` step**, so every anchor in the field survives it.

**A `text` field writes its whole literal string through `writer.set`.** A content object would round-trip through markdown and change what the author typed.

**Tab and Shift-Tab undo each other at every level, the top one included.** Tab makes paragraphs under a paragraph or a list items one level in, and Shift-Tab takes a top-level item out to a paragraph, because in a quill that numbers paragraphs and letters the items under them, a list is a paragraph's subparagraphs, and a writer who demotes 2. to 1a. by Tab expects Shift-Tab to promote it back. A key held down stops at the top level, and a body's Tab never leaves it: Escape then Tab does, and the leaf's accessible description says so, since a keyboard passing through presses the key that edits. Rejected: a drawn hint, which covered the text it described and told a pointer nothing it could use; and announcing each structural change, which grew a message per key for what the document already shows. Rejected: the top-level Shift-Tab doing nothing, which left Backspace as the only way out of a list; Tab after a list continuing the last item, where a writer wanted the next one and Backspace at the item's head still makes the continuation; and a quill opting in, since nesting is the body's structure, not one quill's numbering.

**Markdown never represents an edit.** It reaches a field only at serialize, paste and copy.

**A leaf re-hydrates only on an external change**, gated by canonical-content equality scoped to that field. Content normalizes on write, so `decode ∘ lower` is idempotent only up to normalization, and caret continuity across a leaf's own edits is PM's step mapping.

## The preview

**The preview is a pure view.** It paints and reads geometry off a `LiveSession` the consumer opened, and never mutates it, so one session can take edits from any source. Every option but the session is bound once; a swap of one is the consumer's remount.

**A live session's answers are taken in the call.** The preview and the workspace read either session through one path (`take`), which runs on in the same call where the answer is at hand and waits only on a promise. So over a `LiveSession` a click picks, a structure edit compiles and the page repaints before the handler returns, as hosts were written to expect, and over a `WorkerSession` each late answer is checked against what stands when it lands: the session shown, the canvas mounted, the caret still followed. Rejected: awaiting both alike, one code path that makes every host's compile asynchronous; and a second preview for the worker, which would drift from the first.

**A scroll on iOS never waits on the page's thread.** WebKit holds back a scroll that starts over a cancelable `touchmove` listener until the thread has answered it, and that thread paints a page whole, so where the browser sends gesture events their pinch zooms and the touches are only read, passively. A page's raster drops from the screen's density toward 2× once it would hold more than 2²² device pixels, and the pages a zoom leaves stale repaint one off-screen page a frame. Rejected: a passive listener added once a second finger lands, which WebKit does not consult for a touch already under way.

**A body takes no standing mark.** `markField` tells one field's place on the page from its neighbours', and a body is most of its page, so a writer in it would read every line through the tint for the whole session. The arrival wash still plays there, since it ends.

**A lent plane's pointer is the host's.** The preview puts nothing in the plane it lends over a page, and a click or a resting pointer on what a host put there neither picks nor tints (`lentTo`): a box Fill opens would otherwise also send the reader to the editor.

**A click on a link out asks; a click on a jump goes.** A page draws the address a writer typed and the one a quill fixed alike, so what a click does cannot turn on which it is. Beside an editor a click on either shows the address with an Open, and an Edit where a field owns the text: a phone has no modifier to say which was meant, and a mobile browser hands a link the taps that land near it, so a link that opened at once would send a stray one to a website. ⌘, Ctrl or Shift, a keyboard and a screen reader open it at once, and so does every click where no `onPick` is given. A jump inside stays in the document, so it asks nothing: a contents entry prints its heading's own text, which is in reach of a click where the heading stands. Rejected: editing where the text is a field's and opening elsewhere, which makes two links that look the same differ; and opening on every click, for the stray tap. A jump's box reaches past its ink only to share the gap between stacked lines, and to widen a small mark for a finger: anywhere else that ground is text a click edits.

**A link out is the browser's, and one inside carries no address.** The anchor over a link out is a real `href`, so the address on hover, the new tab, the middle click and a touch screen's link menu are the browser's own. A jump inside has none, because a host may keep its state in the fragment. An address is laid only where it is absolute and `http`, `https`, `mailto` or `tel`, since a relative one would resolve against the host's site.

## Fill

**The page is where the reader points, and the schema is what they edit.** Fill draws a control over each box `session.widgets()` reports and writes through the typed writer at the box's address, so a value is refused by the same rule in the box as in the editor's control, and neither surface holds a copy of the document. Fill never calls a session's `update` where the host compiles (`settle`), so one compile serves both surfaces.

**The door is a rule, not the author's choice.** `doorOf` reads the widget and the schema leaf it binds: a box is typed in place only where the typed string is the value exactly, and anything the box would flatten (marked-up prose, a list item that spans lines) is edited through the schema's control. Rejected: typing plain text into a `richtext` box, which drops the field's marks at the first keystroke; and a per-field switch in the quill, which every author would have to learn in order to get the default.

**Typed text is set by the engine's fit, not by CSS.** The open box takes its face, size, origin and leading from `session.fit`, in the faces the rasterizer draws a base-14 font with, registered with their ascent and descent pinned (`faces.ts`), and a probe corrects the baseline by what the browser's line layout rounds away. So the page that replaces the text on close draws it in the same place. An editable block carries it, since a browser lays a `textarea`'s first line out apart from a block's and no probe beside it can say where its baseline sits.

**Fill takes back its own writes, and no one else's.** A step holds the card field as the document held it before the write and after, and taking it back puts the first in place whole, so a field Fill emptied over a default goes back to unanswered, not to empty. A step whose field holds anything but what the step left is dropped untaken, since putting the field back whole would take another writer's change with it. A box's typing from opening to closing is one step: inside the open box the browser's own undo already steps by keystroke. Rejected: one history for the document, which the editor closes too (README §"What is closed, and why"): its undo is each field's own, and a step of Fill's that reverted an editor's write would take back what its reader cannot see.

**Text a field refuses leaves none of itself behind.** A box writes as it is typed in, and the start of a refused text can be a value (`1` of `1,000`), so an input the field refuses puts back what the field held as the box opened. The closed box keeps its mark and opens on the refused text again until it is mended, left by Escape, or the field is written from elsewhere. Rejected: reading `1,000` as a number, which is a thousand to one reader and one to another.

**A tap opens a box.** Nothing a box shows changes at a hover alone where no pointer rests (`@media (hover: hover)`): WebKit on a touch screen takes a tap whose hover reveals something as that hover, and the box would need a second tap. Under a finger the zoom that makes a box readable clears iOS's 16 px, below which the browser zooms the host page itself and never zooms it back, and stays when the box closes, as a native reader's does: zooming back at each close moves the page twice for every box.

**A box's note stands at the foot of what the reader sees, and takes nothing from the box.** The description stands under the field's name in one note in the top layer, laid along the foot of the pane clipped to the visual viewport, so it stands in one place whatever the box's size and zoom, covers no box the reader is in, and rides over an on-screen keyboard; the open box is revealed over it. It rests cut to two lines and opens to the rest by its button or `Mod-/`. A press on the note is cancelled and its button is out of the tab order, since a box closes when its control loses the focus and on iOS the keyboard drops with it; the parked description is a screen reader's way in. A description that is the field's name again, or a run of its words, shows no note and parks nothing (`adds` in `model.ts`): a form's schema often carries the printed caption there, and a note that repeats the page teaches a reader to skip notes. Rejected: a glyph on the box's corner, which a zoom puts off the screen on any box wider than it, and which closed the box it sat in when tapped; a note anchored to the box, which lies over the next row's caption and moves with every box; a button that raises the note on demand, which hides the one line a reader needed, a date's format; a likeness score against the caption, which a quill's writer cannot predict.

**Where no host compiles, a box's typing compiles as it closes.** Each compile repaints the page whole, and on a phone one at a zoomed box's scale holds the reader's typing and scrolling for most of a second, so a compile as typing rests stalls every pause.

**The cover lifts only once the page is current.** A closing box keeps its typed text over the page until the compile that holds it has painted, so no frame shows the value it replaced.

## Hosting

**The host frees what it made, and nothing else.** A `Quill` from `@quillmark/quiver`'s `getQuill` is borrowed, so freeing it breaks the next caller.

**A key names one picture for good.** The workspace hands a session each key's bytes once, and an image in the editor loads again only when its key changes, so an `AttachmentStore` answers a new key for each picture it keeps, never keeps other bytes under a key it answered, and keeps its keys unique across everything it holds: a key copied into another document names the same picture or none. Rejected: asking the store for every key at each compile, which costs a fetch a picture a keystroke so that a host may reuse a name; and keys a writer names, such as `photo.png`, which two documents spell alike for two pictures.

## The workspace

**One compile runs at a time, and the next is of the document as it stands then.** An edit made while a Worker compiles marks the compile stale and posts nothing, so a writer faster than the compile costs one more, not a queue. A file rendered under an open review holds the same place, since it puts the document in the session for a moment and an edit's compile between the two would hand out another document. `flush` resolves once nothing waits.

**A backend trap is terminal, for the process.** A compile, open, render or paint that fails with `runtime::backend_trapped` leaves the render build's state undefined, so the workspace cancels its pending compile, hands `onState` a state with no session, frees the session once the surfaces have had a turn to unmount (a free the build refuses is swallowed), and never compiles or opens again; editing continues, on the core build. The latch is the engine's (`@quillmark/wasm` rejects every call into a trapped build with its trap), so a workspace standing beside the one that trapped, one created after it, and one whose host met the trap outside it each end `trapped` at their next call into the build. Rejected: a latch in the package's module state, which a trap the host caught outside every workspace never reached, and which a host's tests could not reset. Over a `WorkerEngine` the trap ends that Worker alone, and the workspace still ends: the document that trapped is the one it would compile again, so starting over is the reader's act, on a new workspace.

## The harness

**The harness consumes only the published entries**, so a needed internal is an API gap to fix.

**Every quill comes from a quiver, not the bundler**, so no Typst source or font bytes are in the JS bundle. The app is the workspace's one edge to `@quillmark/quiver`, and where the two tiers meet.

# Changelog

`@quillmark/svelte`. An entry is written into `## Unreleased` by the change that earns it; a release promotes that body to its own version section.

## Unreleased

### Breaking

- **Requires `@quillmark/wasm` 0.157**, where the bibliography belongs to the document and not to a field. Follow its [migration guide](https://quillmark.dev/migrations/0.156-to-0.157/): a `Quill.yaml` declares `bibliography:` under `document:` where it gave a field `type: bibliography`, and a document holds it as `$bibliography`.
- **The strings `bibliographyAll` and `refNoEntries` are gone.** New to translate: `refNew`, `bibliographyLabel`, `bibliographyDone`, `bibliographyForm`, `bibliographyCode`, `bibliographyFormless`, `bibliographyUnfinished`, `bibliographyFields`, `bibliographyUntitled`, `bibliographyYear` and `bibliographyCite`.
- **⌘Z takes back the writer's last edit wherever it was**, where each text and each list kept its own undo. A key pressed in one field can change another, which the editor scrolls to and shows.
- **A file rendered under an open review is the page the preview shows.** `Workspace.render` gives the page with every open proposal taken while `state.review` is `shown`, where it gave the document without them, so a download or a print matches the preview. The document still holds no proposal until it is accepted: save and share from the document.
- **Dismiss reads "Reject"**, on the answer card and in the list of shortcuts. The action is still `dismiss` in `onReview`, `answerReview` and `REVIEW_KEYS`, and the string keys `reviewDismiss` and `shortcutReviewDismiss` keep their names. A bar of your own that says "Dismiss all" now parts from the card.
- **The strings `enumReset` and `enumClear` are gone**, with the row they named. Delete them from your `strings`.
- **The strings `tableAddRow` and `tableAddColumn` are gone**, with the bars they named. Delete them from your `strings`.
- **The handles of a table and a list stand in the margin beside it**, 16px outside its left edge, in a body and on the form. An editor mounted with less room than that at its side cuts them off.
- **The string `undoRemoved` is gone.** A removed row and a removed card are both worded by `undoDeleted`. Delete `undoRemoved` from your `strings`.
- **The string `arrayRemove` is gone**, with the × it named in the list of references. Delete it from your `strings`.
- **The string `reviewOutdated` is gone**, with the "Changed since proposed" notice it worded. Delete it from your `strings`. A change whose Accept would take the writer's own edit is worded by `reviewReplaces`.

### New

- **Undo and redo buttons.** The editor has `undo()` and `redo()`, and `onHistory` says when each has something to do. With `onHistory` set, removing a row shows no Undo message of its own.
- **`@` reaches the whole document.** It lists the headings, figures, tables, equations and code of every card, each beside the title of the card it is in, and the cards themselves where the page prints their titles. A pick gives what it names a label where it had none, in the card that holds it, and a reference is drawn by what it names in any card.

- **References open beside the text.** Pass `VisualEditor` a `beside` that returns the preview's pane, and the list covers it while the text stays live, so a source is cited with the list in view. Where one pane shows at a time, it takes that pane's room.
- **A source is added and edited in a form.** It takes a title, authors, a journal or conference, a year, a publisher and a link or DOI, and an edit leaves the rest of the BibTeX as it was. A **Form / BibTeX** switch shows the same source either way, with nothing lost between the two, and BibTeX pasted into the form is taken as it is. Once a source is added, the list says how the text cites one.
- **`@` ends with New reference**, which opens References on an empty form and cites the source where the `@` stood once it is added. One ⌘Z takes back the source and the citation. **Reference** in the `/` menu opens the `@` menu, and is listed where the template has a bibliography.
- **A citation has Edit source**, under its page and its authors, which opens References on the source it cites. New to translate: `referenceEdit`.
- **A date can be pasted.** A paste anywhere in a date field fills the whole date, from `2028-04-09`, `4/9/2028`, `April 9, 2028` or `9 Apr 2028`. A period after the date is ignored, and a time after it, such as `3:00 PM` or `15:00`, is kept in a field that holds a time and dropped in one that does not. Text that is no date leaves the field as it was, as does a date with dots that is not year first, such as `09.04.2028`.
- **An empty table shows its columns and a line to type in**, where it was a small "+ Add". Nothing is written until a cell of that line is changed.
- **A row of a table or a list has a menu, and so has a table's column.** A press on its six dots opens it, in a body and on the form: Add above, Add below and Delete for a row; the alignment, Add left, Add right and Delete for a column of a table in a body. The first row's says whether it is the header. A drag on the dots still moves the line.
- **The list of references has the six dots every other list has**, where each source had a ×. A press on them opens Delete, a drag moves the source, and so does Alt+↑/↓.
- **The arrow over a table wider than its box scrolls it**, on to the columns past the edge and back from the last one.
- **The hint on an empty line opens the menu it names.** A press on "Type / to insert" does what typing `/` does, and shutting the menu leaves no `/` behind. On a touch screen it reads "+ Insert". What is typed after the press narrows the menu, and stays as text where it names nothing. A host's `slashHint: ''` still draws none.
- **A caret in a link shows its address**, in a small bar over it. A press on the address opens it, and two buttons edit the link and remove it. ⌘K edits it from the keyboard.
- **A link can be added with nothing selected.** The `/` menu has **Link**, and ⌘K does the same: each asks for an address and puts it in the text as a link.
- **The format bar makes headings.** Its first control says whether the selected lines are Text, a Heading or a Subheading, and sets them.
- **The answer card shows a proposal's reason whole**, wrapped inside the card, where it was cut to one line and the rest read on hover. The card stands by its change in an editor of any width.
- **The editor draws the review bar.** `reviewBar` takes a function returning a box of yours, and the editor stands a bar in it while a change is open: two steps between the changes, the current one's place as "4 of 24", Reject all and Accept all. A step moves neither the focus nor the caret. Without `reviewBar` nothing is drawn, so a bar you built stays the only one; to take the editor's, set `reviewBar` and remove yours. New to translate: `reviewBar`, `reviewPrevious`, `reviewNext`, `reviewCount`, `reviewRejectAll` and `reviewAcceptAll`.
- **The review bar says more with less.** With one change open it shows no steps. Where every open change meets the writer's own words it reads "2 changes you edited", which is why Accept all is off. `REVIEW_KEYS.acceptAll`, ⌘⇧↵, presses Accept all while the bar stands, and `editorShortcuts` lists it. `reviewNote` gives the bar a few words of yours after its count. New to translate: `reviewEdited` and `shortcutReviewAcceptAll`.
- **The review bar's up and down arrows stand together.** Under a finger they are drawn larger and close to each other, where a gap twice their width parted them, and each keeps its whole press area.
- **A card has one ⋯ menu** at the end of its title, with Move up, Move down and Delete, where it had two arrows and a delete. On a touch screen the button shows on the card last tapped into, where the arrows stood on every card at once.
- **The answer card's Accept is a tint of the accent** under the card's own ink, where it was the accent solid, which in a dark scheme was the brightest thing on the page.
- **A floating surface casts a stronger shadow in a dark scheme**, where the one shadow for both schemes did not show.
- **A proposal in a table is a flat tint.** A cell a proposal changes takes the tint over the whole cell and a row it adds is one band of it, where each cell held a tinted, dashed box of its own. A cell the proposal leaves empty in a row it adds shows nothing.
- **A record a proposal adds to a list opens.** Its summary opens onto the record it would add, to read and not to write, where a press only selected it.
- **`proposalsBetween` returns `moved`**, the cards the answer moved among those it kept, each by where it stood and the card it now follows. The editor draws no move, so tell the writer or write it with `moveCard`.
- **Strings to translate:** `slashHintTouch`, `formatStyle`, `formatText`, `formatStyleMixed`, `formatHeadingLevel`, `formatMore`, `addCardHere`, `diagNumberExtra`, `diagNoSuchDate`, `diagNoTime`, `dateTimeHint`, `enumChoose`, `fieldResetTo`, `undoQuoted`, `arrayMove`, `tableMore`, `tableBack`, `arrayRowMenu`, `cardMenu`, `tableAddAbove`, `tableAddBelow`, `tableAddLeft`, `tableAddRight`, `tableDeleteLine`, `tableDelete`, `linkRefused`, `linkEdit`, `linkUnlink`, `reviewWas` and `reviewReplaces`. `addCard` is always given a kind, and names the control where the quill declares one; `addCardHere` names it where there are several.

### Changed

- **A web address links on Enter and when it is pasted**, where only a space after it did.
- **Undo after a typed marker made a list, a heading or a quote leaves the marker**, `- ` as typed, where it took the characters too.
- **A table in a body has no bars that add a row or a column**, and no icons under a held line: its menu has both. The table starts on the text's own edge, where it stood in from it.
- **A row of a list or a form's table has no remove button**, and its menu deletes it. What is written takes the room.
- **Tables and lists draw no handles at rest**, on a phone too. The dots come up beside the row, and over the column, that the pointer or the caret is in.
- **Enter on a blank line of a list adds no other**, in the middle of the list as at its end.
- **A press on a choice's selected option unselects it**, back to the default or to none, and the list has no Reset or Clear row. A selected option the host's policy refuses is no longer greyed, so it can be unselected.
- **The format bar is shorter.** It holds the style menu, Bold, Italic, Underline, Strikethrough and Link. Code, the two lists and the font are in a second row that its **⋯** button shows, and the button is tinted while the selection carries one of them.
- **On an iPhone or iPad, the format bar no longer comes up over selected text**, where it met the system's own menu. Bold, italic and underline are in that menu under Format. ⌘K and Alt-F10 still raise the bar from a keyboard.
- **A heading, a figure or an equation pasted into another card leaves its label behind** while the one it was copied from stands. One that was cut or dragged there keeps it.
- **The bibliography is opened from the text**, by the `@` menu and by a citation, where its list stood among the fields. While a source has a problem, or a change to the list is proposed, a **References** button stands after the sections' pills, drawn as a reference is in the text. The list takes a paste or a dropped `.bib` file. It opens in a dialog, or beside the text where the host passes `beside`. Escape or **Done** shuts it, as a press outside does the dialog, and the caret goes back to where it was.
- **A section shuts as it opens, drawn and not cut.** Its fields draw shut at the width they had while its pill and the others glide to their places in the row, where the fields went at once and the pills jumped. An opening section's name glides to the start of its row the same way, and a press part-way through carries on from where the sections are.
- **A removed row hands the focus to the row that took its place**, in every list, record and table, where it went to the row above. After a press that row is neither tinted nor marked on the page. Backspace in an empty row still goes to the row above.
- **`onActiveLeafChange` carries `unmarked`** where a press left the focus on the row of a list or a table. A host that calls `preview.markField` itself passes it `undefined` then; the workspace does.
- **Deleting a card says what went, and offers Undo, in every host.** With `onHistory` set it showed nothing. The message goes after a few seconds there, on a phone too.
- **A number takes a currency sign and commas between thousands.** `$450` is saved as 450, and `1,200` and `$1,200` as 1200, in a field, in a table's cell, in a paste of spreadsheet cells and in `<Fill>`. A comma before any other count of digits is still a decimal point, so `1,5` is 1.5. Any other extra is named with the number shown, as in "Leave out the %: 8.875.", in a field and in a table's cell.
- **A year typed as two digits is one of this century.** `27` shows and saves as 2027, where the date was dropped.
- **"+ Add" stands below the box it adds to**, on the box's left edge, for every list, table, checklist and the references, where it was the box's last line.
- **A checklist opens a line for a new item when "+ Add" is pressed**, where one always stood in its box. The line closes once the item is added, and has a remove button.
- **A row added at the end of a list or a table is in the document once it holds something**, so a stray press no longer prints an empty line. Left empty it stays until you remove it, and a second press on "+ Add" goes back to it. A record is still written as it opens.
- **`arrayAddTo` and `matrixAdd` are accessible names alone.** Every add draws `arrayAdd`, and `matrixAdd` names the button, where it named the line the item is typed in. That line is named by `matrixItemTitle`.
- **Enter in a form's table goes down its column**, from a number's cell too, and adds a row only from the last one, starting in its first column. It put an empty row in under the one it was pressed in.
- **A row that Enter adds to a table in a body starts in its first column**, as one that Tab adds does, where the caret stayed in the column it was in.
- **Tab in a form's table goes from cell to cell and row to row**, and never to a button between them. ⌘/Ctrl+Backspace in a cell with no text before the caret removes the row, as it does in a list of numbers, dates or choices.
- **A removed row is named by its own words**, `“Logo suite” deleted`, where the notice gave the list's name and a number.
- **A field that takes several lines stands two lines tall**, so an empty address no longer looks like a one-line box.
- **A choice nobody has made reads "Choose…"**, where it showed a dash. A quill's `ui.blank_title` still takes its place.
- **An empty date and time reads `mm / dd / yyyy hh : mm am/pm`**, and a refused date says what is wrong with it: that the date doesn't exist, or that it needs a time.
- **Reset says what it gives back**, in a tip such as "Back to 30".
- **The link prompt refuses what is no address.** A word or two, or an address with a space in its host, keeps the prompt open under "Check the address." The words being linked stay tinted while it is up.
- **A cited work is a "reference" in every sentence of the References form**, and a card the quill does not have is called a section of the template, with a message that says nothing is lost.
- **A picture with no width set reads "Automatic".**
- **Every line a card starts under adds one there**, by a press anywhere along it, in place of the button for each kind past the last card and the `+` on the line between two. With several kinds of card it opens a menu of them. A `#` always stands on the line past the last card, and shows on the others under the pointer or the keyboard's focus and while the menu is open.
- **A drag handle's tip says "Drag to move"** ahead of its keys.
- **An added checklist item's remove button waits for the pointer or the focus**. It stays drawn on a touch screen.
- **The tips card closes from any tip.** Its close button stood only on the last.
- **On a phone, a gap parts a card's move arrows from its delete.**
- **A table in a body is drawn as a form's table is**, on white with the same lines. Its header row is bold and no longer gray.
- **The preset's menus, corners and focus ring are the editor's.** A `.qm-dropdown` and the narrow `.qm-menu` take an editor menu's type, rows, tint, edge and shadow, a `.qm-control` has the corners of a field, and the focus ring is 2px in `--qm-accent`. `--qmh-ring`, `--qmh-ring-offset`, `--qmh-mark`, `--qmh-row` and `--qmh-text-row` are new.
- **In the preset's head, a disabled button dims as a disabled icon does**, and a button in a `.qm-strip` is underlined at rest and as tall as a fingertip on a touch screen.

### Fixed

- **The lines between a list's rows run straight to its edge**, where they curled at both ends, and a row whose menu is open is tinted square between them.
- **A table handle's menu has rows as tall as every other menu's.**
- **Menus and popovers stand out in dark mode.** Their edge is as strong as a field's, where it was nearly the colour of the menu, and the small print in them reads at 4.5:1. The format bar's two pickers are filled as buttons, where they were its darkest marks. In the preset, a menu under the head is on the same raised tone and casts a dark shadow, where it glowed white.
- **The system's own Bold, Italic, Underline and Strikethrough**, in an iPhone's Format menu or on an iPad's keyboard, set the same formatting the format bar does, as one step to undo.
- **Undo reaches a choice, a date, a number and a switch**, and the edits made in a card before it was deleted.
- **Undo leaves what other people wrote**, in the same paragraph included.
- **Scrolling with a finger no longer lights up the table row it starts on.** A row lights once a cell in it has the caret.
- **A choice left at its default shows that default where the document answers one of its fields.** The picker stood blank, and the fields of the choice the page printed were not drawn.
- **Holding Backspace over a selected table row deletes that row and no more.** Each delete selected the next row, so a held key took the whole table. The caret now goes to the row or column that took its place.
- **A table's selection ends when you leave the table.** The row stayed tinted while you typed elsewhere.
- **Redo of a removed row, or of a table's row or column, ends where the removal did.**
- **Tab from a card's title goes to what the card holds.** It went to the move buttons, so a sentence typed next moved the card at every space. Shift+Tab from the title reaches them.
- **Pressing a card's arrow again moves the same card on where the page has room to scroll.** The page slides past the card and the arrow stays under the pointer, where a second press put the card back.
- **A click just after a refused number or date reaches what it lands on.** The error's line came in under the press and moved the button away.
- **An error clears as soon as the number is right**, where it stayed until you left the field. The number is saved when you leave the field, as any other is.
- **An emptied body shows its invitation again.** Once its text was deleted, nothing marked where to write.
- **A click on the blank page under a document's text puts the caret at its end**, where the quill has no cards to add.
- **Words typed into a title the page does not print stay gray.** They turned black and bold, as a printed title is.
- **A table in a body is as wide as its words.** Its columns no longer shrink to their longest word. Past the text's width the cells wrap, and what still doesn't fit scrolls.
- **On a phone, Today is a word and not a calendar icon.**
- **Fields share a row only where each has room for a date and its Today.** In a column under 22rem, as on a small phone, every field has its own row.
- **What is wrong with a table's cell is said under its whole row**, by the name of its column. In the cell it widened the column, which pushed a row's other cells off a phone's screen.
- **Undo takes back a number a table's cell refused** once the caret is in another cell, where it did nothing.
- **On a phone, the message of a section the template does not have shows whole.** The section's name covered half its first line.
- **A refused paste of references draws as an error and gives one message**, and the Form switch works from there.
- **In review, the answer card says what a changed date or choice was**, as in "Was 02/16/2026", where only a screen reader was told.
- **In review, a change that would take the writer's own edit says so.** The card reads "Replaces your edit" and draws Accept as quietly as Dismiss.
- **In review, a proposed switch or tick no longer looks like an ordinary one**, and a row added to a table is tinted in every cell. The review's mark stands round the control, which keeps its own colours.
- **Tab in a list or between a text's table cells no longer draws the focus ring round the body.** The ring comes up when Tab moves the focus into the text.
- **A footnote's or an equation's box is no longer cut off by the card below it.**
- **The `/` menu shows `#` beside Heading only where `#` types a heading**, not where it starts a card.
- **Where an equation stands says how it is set.** Alone in its paragraph it is centered, and with text beside it, or first in a list item, it is in the line; it follows as its paragraph is edited, and one undo takes back both. `/` has one **Equation** for the two, found by `inline` and `math` as well, and `slashName` is no longer asked for `inline-equation`. An equation in a document that is opened stays as it was written until its paragraph is edited, and one with a label or a numbering of its own stays centered.
- **Text can be typed in front of a centered equation.** A press to its left or the left arrow puts the caret there, where both went to the text after it or above it.
- **The `/` menu has no Subheading.** `## ` types one, and the format bar's style menu sets one. `slashName` still answers for `subheading`, which names it there.
- **`10*20*30` keeps its asterisks.** A single asterisk opens italics only past a word, as an underscore does.
- **A focused field draws one mark.** A refused field's focus ring no longer covers its red edge, a focused cell in a tall table row had a second dark box under the ring, and an image field's buttons take the editor's ring.
- **On a phone, a wide table no longer shows beside the card title held over it.**
- **On a phone, the first label under a card's title shows whole.** The title's box covered the tops of its letters.
- **With a mouse, a card's title stands the same distance under its rule, whichever card is above**, and a card's arrow with nowhere to go shows no tip.
- **The slow reveal follows `prefers-reduced-motion`.**

## v0.62.0 - 2026-12-27

For Quillmark 0.156, where the main card is the document card.

### Breaking

- **Requires `@quillmark/wasm` 0.156.** Follow its [migration guide](https://quillmark.dev/migrations/0.155-to-0.156/): a `Quill.yaml` declares `document:` where it said `main:`, and an address starts at `document`, as `document.subject`. Stored documents open as they are, and a host calls `quill.conform(doc)` before it saves one again: a title saved by 0.154 or earlier and never set is written in there, or lost. A document's title is written `# document :: Title` in Markdown, which earlier versions do not read; `# Title` still reads. A card kind of your own named `document` needs another name: call it `document_`, which is how saved documents that hold one open.
- **An address that starts at `main` reaches nothing.** Rewrite one you build or have stored, as in a review item, to start at `document`.
- **`main` is `document` in what the editor hands a host**: the document card's `cardId`, its `kind`, and `data-qm-card="document"`, the hook a stylesheet selects it by. `isMain` in a `bodyPlaceholder` call is `isDocument`.
- **The string `cardNumbered` is gone**, with the numbers it wrote.

### New

- **The `#` list shows the line it writes.** Past the `#`, the rest of `# finding ::` shows pale for the kind the list is on. Typing narrows the list and fills the line in, and a space after the `#` leaves the list open. Deleting a word that matched no kind brings it back.
- **A card can be typed as the file writes it.** `# finding :: Loose railing` and Enter starts the card with its title, and the caret goes to its text.
- **A new card's title is filled in and selected**, in a kind that prints titles. It starts as the quill's `seed:` title, or the kind's name. Typing replaces it, and one Backspace leaves it blank.

### Fixed

- **What is typed after a `# ` line starts a card no longer runs into the text below it.** The card's text opens on a blank line.

### Changed

- **`# ` and the `/` menu's Heading write a heading of level 1**, and Subheading one of level 2, where they wrote 2 and 3. Headings already in a document keep their level.
- **A blank title shows "Title" in gray, and prints nothing.** It showed the kind and a number, "Finding 2", or the default the page printed. A card whose title the page never prints still shows its kind there.
- **Escape over the `#` list makes the line a heading**, where it left the `#` as text.
- **A `# ` line shows a pale `section ::` ahead of its title** in a quill whose one kind is a title and a body, in place of `↵ Section` at its end. A line that Enter makes a heading shows nothing.
- **The `/` menu no longer starts cards.** `#` and the buttons at the end do.

## v0.61.0 - 2026-12-27

### New

- **`#` starts a card.** Typed at the start of a paragraph, it lists the kinds of card the quill declares, and picking one starts it there, with the rest of the line as its title and the text under it as its body. A `# ` line stays text until Enter, which makes it a card where it says a kind's name, `# Finding`, or where the quill's one kind is a title and a body, and a heading anywhere else. The end of the line says which, `↵ Section` or `↵ Heading`. `## ` and `### ` are headings at their space, as before.
- **`/` starts a card too.** The menu lists the quill's kinds first, with the `#`, `##` and `###` that type a card, a heading and a subheading. Picked on a heading, a kind makes a card of it and of the text under it.
- **Backspace at the start of a card's title joins it to the text before**, where the card has no field filled in, and Enter in a title goes to the card's text.
- **The arrow keys go on from a title to its text and from card to card**, and out of a table's last row or cell to the text beside it, where they stopped at each edge.
- **Tab picks from the `#`, `/` and `@` menus**, as Enter does.
- **⌘Z takes back a card's move and its adding**, as it does its deletion, and still does once what was typed since is undone.
- **`strings.cardKindsLabel`** names the `#` menu to a screen reader, and `cardMoved` and `cardJoined` say what a move and a join did.

### Fixed

- **An empty body invites with the first sentence of its kind's `body.description`**, not the whole of it.
- **What is typed right after a card is added goes into its title**, where the first letters could be lost while the page scrolled to it.
- **A `#` stays text once its menu is closed**, by Escape or a tap anywhere else, so a space after it starts no heading and no card.
- **A double tap on a card's delete takes one card**, not the next as well.
- **On a touch screen, the undo for a deleted card stays until the next edit**, where it went after six seconds.
- **⇧⌘Z makes a card's add, move, cut, join or delete again** once ⌘Z took it back.
- **A held title no longer flickers** as its card leaves the top of the pane, where it wraps or has its kind over it.
- **Redo with nothing left to redo no longer undoes**, on a keyboard that sends ⇧⌘Z in lower case.
- **High contrast shows the highlighted row of a menu** and the ring round a focused body.
- **A held card title covers the lines of the list under it**, and the menu on a line between cards scrolls where it is taller than the room it has.
- **A list's rows can be put in order with a finger.** Each row shows its handle at its start on a touch screen, with the text moved over to clear it, where it was 12px wide, drawn only on the row being typed in, and a drag on it scrolled the page. The row follows the finger, and letting go no longer opens the keyboard.

### Changed

- **A new card takes the focus at its title** where the page prints one.
- **A card is added at the end from a button for each kind**, such as "# Finding" and "# Remark", in place of one button that opened a menu. The `+` on the line between two cards shows as the pointer reaches the line. On a touch screen it stands only under a card with no body, where `/` and `#` have nowhere to be typed.
- **`strings.cardDelete` is "Delete" and `cardTitle` is "Title"**, and a card whose title is its kind's name says it once.
- **A card's move and delete show with the pointer or the focus on it**, and always on a touch screen. A move with nowhere to go shows nothing.
- **A title draws no tip**, and a name that never prints is lighter than one that does.
- **Cards are lighter.** A title is a little smaller and closer to what it titles, and the kind over it shows only in a quill with more than one.
- **Boxes that share a row are as tall as the tallest**, where one whose value wrapped left its neighbour short. While a message stands under a box, the boxes of its group keep their own heights.

## v0.60.0 - 2026-12-26

For Quillmark 0.155, where every card has a title of its own.

### Breaking

- **Requires `@quillmark/wasm` 0.155.** Follow its [migration guide](https://quillmark.dev/migrations/0.154-to-0.155/) for documents kept as Markdown; stored documents open as they are.
- **A card's title is part of the document**, typed in the card's header as one line of formatted text, and printed where the quill prints titles. `$ext.editor.title`, the name the editor kept to itself, is neither read nor written, so names given to cards before this no longer show.
- **`titleFields` is gone.** A field named `title` is drawn as the heading without it. For a heading drawn from any other field, declare `title:` in the quill.
- **An untitled card is named by its kind and its number**, "Finding 2", in gray, where it took the words of its first field. Once it has a title, its kind stands small above it.
- **The heading commands write `##` and `###`**, and typing `# ` gives `##`, since `#` is the title's. Headings already in a document keep their level.
- **The strings `cardTitleNote` and `titleGhost` are gone**, and `documentTitle` is new: the name a screen reader gives the document's title.

### New

- **The document's title is typed at the top of the page**, where the quill declares one.

### Changed

- **A scroll past the top or bottom of an editor in a pane goes on to the page around it**, where a finger on the form was stuck there.

### Fixed

- **A number typed with both marks is read**: `1,250.50`, `1.250,50` and `1,000,000`. They were refused, and the advice for the second was a thousandth of it. `1,500` alone still reads two ways and is refused. A number box in `<Fill>` reads its marks the same way, where it refused every comma.
- **The advice to leave out a comma is given only where it separates thousands.** A stored `1,5` was answered with 15.
- **`focusField` on a list or an object with an entry to fix lands on that entry**, where it went to the first cell. A landing on a cell past a table's edge scrolls the table to it.
- **A long dropdown fits the room it opens in**, where its first options could stand out of reach.
- **Typing in the first column of a table brings the column fully into view.**

## v0.59.1 - 2026-12-26

### Changed

- **A switch stands as close under its label as a box does**, where the gap made the label read as a caption of the field above. On a touch screen the switch is the size a phone draws its own.
- **A character count shows only near its limit**, in the last quarter of a field's `max:`, as a list's does.
- **An empty image field and an empty list of records stand as close under their label as a box does.**
- **A menu's rows are 44px tall on a touch screen**, as the fields are.
- **Removing a line of a list leaves the focus on the next line's remove**, where it went into the text and raised a phone's keyboard.

### Fixed

- **A tap on the empty end of a date no longer writes today over it.** The Today toggle takes no press while hidden, and pressed off it gives back the date it replaced.
- **A date typed with no time stays in a `datetime` field**, marked for the time it lacks, where leaving the field emptied it.
- **A date in a table keeps its column's width on a phone**, where it ran under the cell beside it.
- **A time that wraps under its date wraps whole.**
- **The first tap on a field in iOS Safari puts the caret in it and opens the keyboard.** A text field with a description, a date and a table's cell each took a second tap.

## v0.59.0 - 2026-12-25

### New

- **The preset draws an editor standing in a page.** `.qm-embed` in place of `.qm-workspace` puts the same head and split in a column of your site. It goes down to one pane by its own width, not the window's, and takes `--qm-*` properties set on it. See [In a page](THEMING.md#in-a-page).
- **`.qm-verbs`, `.qm-tabs`, `.qm-sheet` and `.qm-strip`** in the preset: a head's buttons at every width, more than two views as tabs, and the strip over the page that says what is wrong.

### Changed

- **A shut section's pill is outlined** in the line that runs beside an open one, where it was a grey fill.
- **The preset's focus ring stays inside `.qm-page`, `.qm-workspace` and `.qm-embed`**, where it reached every control on the page. If you use the preset's classes outside all three, put `.qm-page` on your `<body>` or draw a ring of your own.

## v0.58.0 - 2026-12-24

### Breaking

- **`bibliographyAdd` is `bibliographyFile`** in `VisualStrings`, the button that chooses a file. New to translate beside it: `bibliographyRefused`, `bibliographyHeld`, `bibliographyAll` and `bibliographyCancel`.
- **`addCard` is a function** in `VisualStrings`, given the title of the one card kind a quill declares, or `undefined` where it declares several. The button reads "Add P.S." or "Add", where it read "Add card".
- **The preset's head draws its verbs as words alone**, and `.qm-lead` outlines the one the page is for, where `.qm-filled` filled it. `.qm-filled` stays for a dialog's action. `--qmh-accent-seam` is gone.

### New

- **`onFieldErrors` names the fields drawing an error**, in the page's order, each time that set changes. An entry the editor refuses, such as February 31, never reaches the document, so the preview goes on printing the value before it; a host can now say so, and take the reader there with `focusField`.
- **A `bibliography` field lists its works**, where it was one box of BibTeX. Each is a row named as the `@` menu names it, which opens onto its own BibTeX and is removed by its ✕. **Add** takes a paste or a file, skips a work the list holds word for word, and says so where the text names no work. ⌘Z takes back an add or a removal. The value stays the BibTeX source, and what no row draws is kept.

### Fixed

- **On a touch screen, a table's Add starts where its rows' text does.**
- **A screen reader hears a dropdown's value, and each option as the arrows reach it.** The closed dropdown is a `combobox`, where it was a button that said its label alone. A test that finds one with `getByRole('button')` looks for `combobox`.
- **A closed record is spoken with the words it shows**, `Authors, item 1, Martin Haug`, where it was its number alone.
- **In Firefox, a click from a table's cell into the text beside the table lands where it was pressed.** The caret went back to where it stood before the cell, so what was typed next went there.
- **A date field stands as tall as the field beside it on a phone**, where it could hold an empty second line.
- **Cells selected by a drag stay selected in Safari**, where the drag could end with none, and typing after one lands in the cell the drag began in, where Firefox dropped it.
- **An equation on its own line has the same gap under it in Firefox** as in other browsers.

## v0.57.0 - 2026-12-23

The editor writes an academic paper, with figures, equations, citations and cross-references, and is drawn as one page rather than a stack of boxed cards. It needs `@quillmark/wasm` 0.154.1, and a host that themes or translates it has changes to make.

### Breaking

- **The peer is `@quillmark/wasm` 0.154.1 or newer.** Upgrade the two packages together: an earlier editor over 0.154 drops figures and labels at the first edit of a body, and its peer range does not warn. The engine's own breaks, a stored document's new version among them, are in its [migration guide](https://github.com/birdorbs/quillmark/blob/main/docs/migrations/0.153-to-0.154.md).
- **`--qm-bg` colours a field**, where it coloured a card. The page the fields stand on is derived a step darker, so to match your own page set a `background` on `.qm-editor`.
- **Alt-click no longer opens a section beside the open one**, and the `groupBeside` string is gone. A card keeps one section open.
- **`LeaveStrings` is `leaveHint` alone**, where it held `leaveTaught`, `leaveArmed`, `leaveNested` and `leaveLifted`. The pill that named the way out of a body is gone. A screen reader hears the hint on arriving, and `.qm-leave-hint` is never drawn.
- **Two strings changed what they are for.** `matrixAdd` is an accessible name alone. `optionalGhost` stands in every empty box that may stay empty, a dropdown and a list included, and reads "Optional".
- **A translation has new strings to add**, and shows English for each one it leaves out:
  - Cards: `cardNumbered`, `cardTitleNote`, `titleGhost`.
  - Errors: `diagRefused`, `diagOutOfRange`.
  - References: `refLabel`, `refKind`, `refCitation`, `refNoEntries`, `refNamed`, `refSentence`, `refUnresolved`, `referenceText`, `referenceDetail`, `referenceInSentence`, `referenceRefused`.
  - Figures and images: `figureLabel`, `figurePlacement`, `figurePlacementOption`, `captionAdd`, `captionGhost`, `imageWidth`, `imageWidthOption`.
  - The bibliography: `bibliographyGhost`, `bibliographyAdd`.
  - Links on the preview, in `PreviewStrings`: `linkLabel`, `openLink`, `editLinkText`.
  - `slashName` also answers for each new item of the `/` menu.
- **A `.qm-pane` never scrolls sideways.** A host's own content wider than the pane needs a scroller of its own.
- **`markField` with a body's path takes the standing mark off and places none**, where it tinted the body's whole box.
- **`noCardKinds` and `arrayDrag` are gone from `VisualStrings`.** Delete either from a strings object that sets it. A card of an unknown kind says one line, `unknownKind`, and a row's grip names its keys alone.
- **Error wording changed, so a translation of these strings is stale**: the number, date and switch refusals, `proseHeld`, and `renderFailed` and `refused` in `<Preview>` and `<Fill>`. New to add: `undoDeleted`, `diagNumberComma`, `diagNotAChoice`, `diagNoTitle`, `diagOneLine`, `diagFormatting`, `diagEntryLeftOut`, `diagInside`, `refRowKind`, and `dateFormat` in `FillStrings`.
- **`formatDiagnostic` hears a refused cell as its own `validation::*` diagnostic at the cell's `path`**, where it heard one `edit::field_coercion_failed` for the field. A host that matches on that code for a list, a table or an object matches the `validation::*` codes too.
- **A warning no longer marks its control.** It draws in the label's ink and sets no `aria-invalid`, so a host's style or test that found a warning by the danger ring finds none.
- **`<Fill>` is experimental**, with `createFill`, `FillOptions` and `FillStrings`: its API can change or go in any release, and Quillmark App no longer mounts it. The exports are as they were. To fill in a PDF form, mount `VisualEditor` beside `<Preview>`.
- **Over `<Fill>`'s boxes `markField` draws a rule along the box's foot**, where it tinted the box. The tint there means unanswered.
- **The page shows every edit, and moves for nothing else.** Under `createWorkspace`, changing any field, a list row, a switch or a date brings its place on the page into view, as adding or moving a card does, where only typing in a text field did. Entering a field and moving the caret no longer move the page, and scrolling the page by hand holds it until the next edit. It moves the least that brings the edit in with a few lines to spare, where it centred the caret, and not at all for one on screen. It glides there, or goes at once under reduced motion. `WorkspacePreview` takes `followEdit` where it took `focusPosition` and `endFollow`; `<Preview>`, `<Fill>` and `createPreview` have it.

### New

- **An equation draws typeset in the editor.** It read as its TeX between dollars. A display equation stands centred on a line of its own and scrolls where it is wider than the text; the drawing follows the TeX as it is typed in the panel. A command the drawing does not know shows as its name inside the equation, and TeX it cannot read shows as its source; the page may still print either. [KaTeX](https://katex.org) is a new dependency, about 80 KB compressed with its fonts apart, fetched the first time a document shows an equation. A host whose `font-src` is restricted allows its own origin and `data:`.
- **A press on an equation, a footnote or a reference puts the caret in its panel.** The panel opened with the focus still in the text, so what was typed next landed after the equation, and a finger on the panel's input closed it. An arrow key still only selects. Shift+Enter in a display equation's input begins a row, and Backspace in an emptied input removes the equation or the footnote.
- **What is selected in a body is tinted, and no box is drawn round it.** An equation, a reference, a footnote, a picture, a list item and a table take the accent as a soft fill that fits them, as a table's row did, where each took the focus ring. An equation's panel is one box.
- **The arrow keys leave an equation's box**, past either end of its TeX and up or down from its one row, as they leave a footnote's. The caret stopped there. A press beside a display equation leaves it too. On a phone the box no longer zooms the page or corrects the TeX, a tap on blank space closes it, its return key reads Done, and a second tap on the equation keeps the caret in the box.
- **Emptying the box of an equation, a footnote or a reference removes it**, by any way out but Escape. It came back unless Backspace was pressed once more. Tab leaves the box as Enter does.
- **An equation's TeX survives a save whatever is typed.** A bare `$` or `%` is escaped, an open brace is closed, and a backslash with nothing after it goes. `50% x` was cut at the percent sign, and `a$b` reopened as an equation and loose text. Dollars or `\(…\)` pasted round the TeX come off. In the text, `\$x$` and `$x$` in backticks stay as written, where the first kept its backslash and the second became an equation.
- **Equations are drawn wherever they are named.** The `@` menu and a reference draw an equation of one row, where they showed its TeX. An empty equation reads "Equation". `/` offers **Inline equation** beside **Equation**. The arrow keys stop on a display equation from either side. An equation wider than the text fades at the end it is cut. `AtomStrings` gains `equationBlank`, and `slashName` answers for `inline-equation`.
- **A reference to something in the body draws the first three words of its name.** `Table: Average distance from the Sun` draws as `Table: Average distance from…`, its title holding the whole; an equation is drawn and a citation keeps its entry.
- **A paper is written in the editor, from a blank quill, with no markdown and no labels.**
  - `/` inserts a subheading, a display equation, a footnote, an image from the disk and a reference beside what it offered. Its rows show names alone, and the query matches the name as drawn or the command.
  - `@` lists the bibliography's entries and the body's figures, tables, listings, equations and headings. Picking one writes the reference, and labels its target where it had no label.
  - A reference draws as what it names, `[@vaswani2017]` as `[Vaswani et al., 2017]` and `@tbl:bleu` as `Table: BLEU scores`, with a long name cut to three words. The document and a copy's text hold the markdown. Selecting one opens a panel with a page or other detail, or its markdown where it cites several works.
  - A table, a code block or an image takes a caption, a figure its place on the page, and an image its width beside its alt text.
  - `$x$`, `$$x$$`, `[@key]`, `@key` and `: ` under a block become what they spell as they are typed or pasted. Two sums of money in a sentence stay money.
  - A `bibliography` field is a box of several lines, which takes a pasted or dropped `.bib` file, or one from a button.
  - A reference the compile could not resolve is underlined, and a `bibliography::` warning draws under its field. Both read the `diagnostics` a host already passes.
  - Labels, `{.unnumbered}`, superscripts and subscripts are kept through an edit and drawn. A label's own text and a heading's or an equation's numbering are written in the document's markdown: no control changes them. A copy of something labelled lets go of the label.
- **Links on the preview work.** A contents entry, a reference, a citation and a footnote's mark glide the preview to where they lead and wash the line; one from the keyboard takes the focus to that page. A click on a web, mail or phone link shows its address with **Open** and, where its text is in the editor, **Edit text**, which is what a click on it did. ⌘-click or Ctrl-click opens it at once, and a preview with no `onPick` opens every link on a click. A page that holds a link is a `group` to a screen reader.
- **The preview can compile and paint off the page's thread.** `createWorkspace` takes `@quillmark/wasm`'s `WorkerEngine` where it took an `Engine`, and `<Preview>` and `createPreview` take the `WorkerSession` it opens. On a 15-page memo with the page's thread slowed four times, the slowest key in a typing run took 0.2 s, where it took 1.2 s. A host on an `Engine` changes nothing. `Workspace`, `WorkspaceState` and `WorkspaceOptions` take the session's type, a `LiveSession` unless said, and `PreviewSession` names either. `<Fill>` takes a `LiveSession` alone.
- **`titleFields` names the field a card is titled by**, kind to field name, and the editor draws it as the card's heading: `<VisualEditor titleFields={{ main: 'subject' }} />`.
- **`VisualEditorVerbs` types what `bind:this` reaches**, with a comment on each verb.
- **The editor is one page.** A card starts under a rule and its title, labels stand over their fields, and only a field is raised. A list, a table and a matrix are one box each, and an empty list is no box. A body reads as the page's own text, at least three lines tall, with its first two levels of heading larger than the text.
- **A card's sections.** A shut section is a pill beside the others, and an open one takes the whole width with its fields set in. A card with no body, or with a field still to be filled in, starts with that section open; any other starts with its sections shut.
- **A card's title.** A long one wraps, and in a `.qm-pane` it stays at the top while the card is read. Two cards a kind names alike are numbered, as `Routing indorsement 2`, which is neither printed nor stored. A title that is not one of the card's fields says that it is not printed. A card's controls are always in sight, and a card that is the only one has no move controls.
- **Short fields share a line on a phone too**, a list's record included. `ui.compact` on a field is still the last word.
- **Labels and counts.** "(default)" is heard by a screen reader and no longer drawn, since a default's value already reads fainter. A matrix reads `2 selected`, and a list nearing its limit `Up to 3`.
- **Reset can be undone**, by the Undo in its place or by ⌘Z, until the field is edited or left.
- **The format bar shows the formatting that is on**, to the eye and as `aria-pressed`. Over a selection that is bold in part, Bold and ⌘B make the rest bold, where they took the bold off; the other marks answer alike.
- **A refused edit says what the field needs**, where it drew the engine's sentence, and a number past a field's `min` or `max` says the bound. `formatDiagnostic` still comes first, and `onError` still carries the engine's words.
- **A table a proposal adds is drawn as a table**, read-only, where it read `[table]` until it was accepted.
- **A folded row and a card's title read as printed text**, without their Markdown.

### Fixed

- **A date that does not exist is refused, with its digits kept.** Typing 04/31/2026 saved 04/01/2026, and 02/31/2026 saved a date in the year 1202.
- **A refused value is marked where it is.** A number and a text box take the red edge a date did, and a list, a table or an object marks the cell at fault. `formatDiagnostic` hears a refused cell as its own `validation::*` diagnostic at its own `path`, where it heard one `edit::field_coercion_failed` for the field; a refused scalar's `args` gain `value`.
- **One mark, one meaning.** The accent ring is keyboard focus alone, the box or row being typed in has the dark edge, pink is only a refused value, and a bibliography's warning is no longer red. A character count darkens at its limit and turns red past it.
- **The format bar, its link prompt and the `@` menu fit a phone.** The bar scrolls sideways where it is wider than the pane, its font picker last. Escape in the link prompt goes back to the selection.
- **The first tap in an equation's, a citation's or a picture's panel types there**, where the text went into the body. A tap outside closes the panel, blank space included, and a button tapped right after typing in it acts on what was typed. The bibliography no longer zooms the page on an iPhone.
- **Backspace held in an empty caption stops at the block above it.**
- **Shorter words, and one word for each thing.** Errors say what to enter, a card is "deleted", a listing is "Code" and a heading "Heading" in the `@` menu, and a value that is not among a field's choices, holds several lines or holds formatting is said plainly. New strings: `undoDeleted`, `diagNumberComma`, `diagNotAChoice`, `diagNoTitle`, `diagOneLine`, `diagFormatting`, `diagEntryLeftOut`, `diagInside`, `refRowKind`. `noCardKinds` and `arrayDrag` are gone.
- **Fixes to the experimental `<Fill>`:**
  - **`<Fill>` says what is wrong with a box.** Text a box refuses, cuts off or prints as a question mark shows its reason in the note at the foot of the page, where only the red line showed, and the line stays on the closed box until the text is mended. A date box shows `YYYY-MM-DD` as it opens. `dateFormat` is a new string.
  - **A tap on a `<Fill>` box beside the editor types in that box.** On a phone, the zoom that opened it could send the tap to another field in the editor.
  - **On a `<Fill>` page a tint means unanswered.** The box with the focus, there or in the editor, takes an accent line along its foot instead. A signature box says that it is signed on the finished PDF at a tap and to a screen reader, and on a touch screen every box's note names it.
  - **`<Fill>` saves no part of a number it does not take.** `1,000` stored `1`, and closing the box took the warning away. The field keeps what it held, and the box stays marked and opens on the typed text again.
  - **`<Fill>` closes over an engine that has crashed**, where an open box threw from its teardown. The box keeps saving what is typed and reports the crash to `onError`.
- **A page the preview cannot draw says what to do**: "This page can't be shown. Reload to try again."
- **A number field saves the number typed, or refuses it.** A character it did not take was dropped and the digits around it joined, so `2.5` in a whole-number field saved 25 and `1,500` saved 1.5. What is not a number now stays in the box with the field's error. `1,5` still saves 1.5; `1,500` is refused, since it reads two ways.
- **A paste or a keystroke no longer stops a field saving.** A character the store refuses, such as a bidi control or a vertical tab, lands as the nearest one it takes, and markup it refuses lands as text or as the default. Before, the field kept drawing edits that never reached the document.
- **An equation in a one-line field or a table cell survives an edit**, where the edit deleted it, or stopped the body saving. Equations and references draw and edit there as in a body, and in titles and list rows.
- **An invalid cell no longer loses the edits beside it.** They stand in the control and are saved with the commit that mends the cell.
- **A comment stays with its text** through Tab, Shift-Tab, moving a block, merging or clearing cells and pasting a copy of a table. An undo does not bring back a comment that has since been placed again.
- **A linked image, equation or footnote keeps its link** through an edit of the field.
- **Undo and redo.** ⌘Z after Accept reopens the item and leaves alone a value a host or another person has stored since. Redo brings back the text of a split row. Undoing a card's removal brings back the review items that name it by position. Undo after pasting several lines into a list never written unsets it.
- **A proposal that would pass a field's `max` is not marked accepted.** Accept leaves it open, and `answerReview` leaves it out of what it answered.
- **A refusal goes with the value it refused**, when another writer changes the field or its card becomes a kind whose field takes the value.
- **A list keeps the caret in its row when another writer adds or removes one above**, and another writer's edit no longer reopens a slash menu that was dismissed.
- **An image the store is slow to answer no longer holds the preview.** The workspace waits 300ms for an `AttachmentStore`, draws the page without the image, and draws it again when the image comes. `flush` and `render` still wait for it.
- **An editor in a pane scrolls down and never sideways.** A wide table in a body ends inside the pane and scrolls in its own box, and a table on a phone scrolls before it splits a word.
- **A panel that opens under the last line in view scrolls into view.**
- **`2 * 3 * 4` stays as typed.** A pair of `*`, `**`, `_`, `__` or `~~` with a space on its inner side marks nothing, as in markdown.
- **A copy as text keeps a line break and an equation**, as a line end and as its TeX.

## v0.56.0 - 2026-12-22

**An image names its key `src`, and the peer is `@quillmark/wasm` 0.153.0 or newer.** The editor draws an image by its island's `props.src` and a pasted picture is written with it, where both were `props.url`. A document stored before loads as it did. Upgrade the two packages together: 0.153 refuses the `url` an earlier editor writes, and stores documents a 0.152 build cannot read, so upgrade every reader of a store before any writer.

**An `image` inside an `object`, a variant, a matrix member or an array takes a picture.** It drew a text box that held no picker, where only a card's own `image` field drew the picture, its buttons and its alt text.

**Tab nests a paragraph, and Shift-Tab takes it back out.** Tab on a paragraph under another paragraph makes it a list item, joining a list right above or below and taking its kind, else a bulleted list; over several paragraphs each becomes an item. A quill that numbers paragraphs prints it as the subparagraph of the one above. Tab on a paragraph right after a list makes it the list's next item, where it continued the last one. Shift-Tab on a top-level item takes it out to a paragraph, where it did nothing, and a held-down Shift-Tab stops at the top level. The leaf's status region says what each did, the Tab naming the way out; `LeaveStrings` gains `leaveNested` and `leaveLifted`.

**A `.qm-head` stands at `--qmh-head`, 56px, at every width.** Its padding and rule were added on top of the depth, so it stood 73px, and the narrow head's ⋮ menu opened over the head's lower edge and the ⋮ itself; the head now counts both, and the menu tucks under it. Under the threshold a `.qm-icon` is drawn at the control height, level with the pane switch, and pressed at the touch floor, as the switch is.

**`<Fill>` makes the page the place a reader answers.** Over a quill whose backend reports its boxes, an acroform quill today, every form field is a control on the page: a checkbox or a radio button toggles, a text box or a dropdown is typed or picked in where it stands, in the face and at the size the PDF will draw, and a box whose field holds more than typed text hands it to the editor through `onPick`. A date is typed as the document writes one, and a matrix member's checkbox ticks it. `Mod-Z` on a resting box takes back Fill's newest write, as `undo()` does for a host's button, and `redo()` puts it back. It carries the preview's verbs, so a workspace takes it as its preview, takes another `session`, `quill` and `doc` in place with the reader's zoom and scroll standing, shows the page without boxes under `readOnly`, and compiles the session itself where it is given no `settle`. An open box's `description` stands under the field's name in a note at the foot of what the reader sees at any zoom, unless it only repeats that name. `createFill` is the same surface without Svelte.

**The preview lends a plane over each page.** `layers()` and `onLayers` hand a host one empty element a page that scales with it, and a click or a resting pointer on what the host puts there is the host's. `zoom()` reads the zoom the pages hold to, `paperAt()` the colour drawn at a point, and `keepClear()` stands the zoom pill over a strip the host lays across the pane's foot. A page is a `group` to a screen reader while its plane holds anything, and an `img` otherwise.

**The preview zooms to 300%.** A gesture, `Mod +` and `setZoom` reach 300%, where they stopped at 200%, with a step at 300%: a form's small print is readable under a finger only past 200%.

**The preview scrolls on iOS without waiting on a paint.** Where the browser sends gesture events, a pinch zooms through them and the preview's touch listeners no longer hold a scroll back. A page whose raster would hold more than 2²² device pixels paints at 2× on a denser screen, and none holds more than 2²⁴, so a zoomed page on a phone paints in a third of the time and never past what iOS draws a canvas at. A zoom repaints the pages on screen first and the rest a frame apiece.

**A field's outline is drawn at its label's ink.** Every field's edge rests at the colour of the label over it, where it rested at a fifth of the ink, so an empty field reads as a box at a glance; the field with the focus takes the full ink. The hairline over a card's body and the lines between a table's rows deepen with it.

**A card's name is one step up the type ramp, not two.** The card title stands one 1.125 step over the section headers inside it, about 16px at the default `--qm-font-size`, where it stood near 18px and outsized the document it heads. It sets semibold, stands as far off the card's top edge as off its side, and the rule under it runs edge to edge with a little more room before the first section.

**A previewed page is centred where scrollbars take up space.** `.qm-preview` reserves the scrollbar's width on both edges, where it reserved one and the page stood off centre by half a scrollbar.

**An `AttachmentStore`'s key names one picture for good.** The editor and the workspace read a key's bytes once and hold them, so a store answers a new key for each picture it keeps, never keeps other bytes under a key it answered, and keeps its keys unique across everything it holds. The contract was assumed and is now stated; a store that reused a key showed the old picture in the editor and the preview until the page reloaded.

## v0.55.0 - 2026-12-17

**A removed card comes back by ⌘/Ctrl+Z alone.** The control at the foot of the cards that named the card removed last and restored it is gone, and with it `VisualStrings`'s `undoRestore`. A removal's toast offers the card back as before, and ⌘/Ctrl+Z off a text control restores it past the toast until the next edit lands; past that edit the card is gone.

**The focused field is marked on the page by a tint, not a bar.** The field with the focus takes a faint `--qm-accent` tint over its value on the page, the shape the hover tint has, where a bar stood in the margin beside it.

## v0.54.0 - 2026-12-17

**One-line text takes its direction from what is typed.** A one-line field, a field of lines, a card's title and an open matrix's item title and add box run right to left when their first letter is Arabic or Hebrew, where they stayed left to right on a left-to-right page. A block field and the body keep the page's direction.

**A table pasted into a table cell fills the grid from that cell.** Rows copied from a spreadsheet, a document or a markdown pipe table land one value per cell, starting at the caret's cell or at the first cell of a held rectangle, where they ran together as one line of text in that cell. The table grows to fit, a merged cell the paste reaches is split, and one undo takes the whole paste back. A one-cell table, a table copied with prose around it and plain text paste into the cell as text, as before.

**A pipe table typed line by line becomes a table.** The Enter that closes a delimiter row (`|---|---|`) under a pipe row with the same number of columns turns the two lines into a table island with one empty body row, and the caret goes into that row's first cell. The header keeps its marks and an escaped pipe, and the delimiter's colons set each column's alignment, as a paste of the same lines does.

**A footnote or an equation no longer holds its field read-only.** Each is an atom in its line, as an inline picture is, so the text around it edits. Selected, an equation hangs an input under its line holding its TeX, and a footnote one holding its note; Enter takes the caret into it, Enter or a blur writes it back as one undo step, Escape puts it back, and an emptied input writes nothing. A note with formatting, several paragraphs or a comment on it shows read-only under its mark, kept as it is. Backspace or Delete beside either selects it first, so the note is in view before the press that deletes it. An equation and a footnote copied in the editor paste back whole, a block markdown paste holding one lands it as its island, and a plain-text copy carries an equation as its TeX between its dollars. A field holding an island of a type this build does not know is still held. `VisualStrings` gains `equationTex`, `footnoteNote`, `footnoteLabel` and `atomHeld`.

## v0.53.1 - 2026-12-16

**On a touch screen a tapped button no longer keeps its hover fill, and the tips card's controls sit closer together.** A glyph button, an add strip and a chip draw their hover fill and ink only where the pointer can hover, so the tips card's × no longer shows a filled square after the › tapped into it. Under a coarse pointer the tips card's ‹ and › keep their 44px targets but overhang the counter beside them, so the three controls take about two thirds of the width they did and the tip has more of the line.

## v0.53.0 - 2026-12-15

**The tips card reads as the editor's, not as the body's next paragraph.** It is a drawer under the main card: the well's tone inside a hairline, inset a little from the card's sides so the card's bottom edge is the seam, its hairline the one that divides a card's fields from its body, where it was a warm tint flush with the card and no edge between them. The tip is drawn in the label face, size and ink, where it was a typewriter face at the body's size. Inline code keeps the mono face inside a hairline and bold takes the written ink. Under forced colours the drawer draws the main card's edge.

**The tips card pages with ‹ and ›, and a counter says where it stands.** The foot's dots and its Next and Dismiss labels give way to a `2 / 3` counter between two glyphs held on the tip's first line, so paging never moves a control from under the pointer and a long tip runs on beneath them. On the last tip › becomes ×, the dismiss, and it ignores a press for a moment after it appears, so a reader paging quickly does not dismiss by accident. Escape inside the card dismisses from any tip. `VisualStrings` gains `tipsPrevious` and `tipsPosition`, which replaces `tipsDot`; `tipsNext` and `tipsDismiss` read `Next tip` and `Dismiss tips`, being names now and no longer labels beside a glyph.

**The page and the form point at each other.** A mouse resting on the page takes a pointer cursor and a faint tint over the field a click there would land in; a pointer crossing the page draws nothing. The field with the focus stands marked on the page by a bar in the margin beside its value, in `--qm-accent`, until the focus leaves the editor: `preview.markField(field)` draws it, `<VisualEditor onFocusLeave>` says when to clear it, and `createWorkspace` wires both, a host with its own preview handle adding `markField` to it. A pick that lands on a field out of view, or in the last fifth of the pane, arrives centred; one on a field already in view moves nothing.

## v0.52.0 - 2026-12-15

**A card's panels open one at a time again.** Opening a section closes the one that was open, and the pressed header stays in view as the section above it closes; ⌥/Alt-click or Alt+Enter opens a section beside the open ones, which the header's tooltip says (`strings.groupBeside`). A landing in a closed section opens it alone, and one in an open section leaves the others open.

**A focused table cell rings the whole cell.** The edge and the raised plane take the cell's column and the row's height, the same shape in every column, where they hugged the control: a number's box around its figure, a one-line box in a row another cell wraps. The value stays on the row's first line.

**A table field's row lights up by the rule its controls come up by.** The row the pointer is on and the row the focus is in each take the well's tone, where a hovered row stayed bare while another held the focus though its handle and remove had come up. The tone spans the whole row, under the remove and the handle too, where it stopped short of the remove.

**A field's edge deepens with the focus and no longer with the pointer.** A field, a joined array row, the body's hairline and an added item's title rest as they are under the pointer; a table's cell draws no edge until the caret is in it. Buttons, chips and the controls that come up with a row or a field still answer the pointer.

**A hairline divides a card's fields from its body.** It runs across the card at the top of the body's region, in a field's edge colour, and deepens as a field's edge does while the body has the focus; a card whose body comes first draws none.

**A press anywhere in the body's region writes in the body.** The margin around its lines puts the caret at the nearest text, where it landed nowhere.

**A table's controls come up with the line they act on, the way a form table's do.** The cell the pointer is on and the cell the caret is in each draw the grip of every row and column they cover, a merged cell's included, and the add bar past the last row or column they stand in, so adding a line no longer waits for the pointer to find an invisible edge. On a phone, where nothing hovers, the add bars rest drawn and a tapped cell draws its grips, where every control stayed hidden. A grip shows the grab cursor, and a column border's rule runs the table's full height while it is hovered or dragged.

**The preset draws a tool's head.** `.qm-head`, `.qm-pick`, `.qm-icon`, `.qm-flip`, `.qm-menu` with `.qm-more`, `.qm-filled`, `.qm-pair` with `.qm-caret` and `.qm-dropdown`, and `.qm-seam` are the head studio, the served app and the playground share: one row on the plate, the title as a choice, the pane switch, the verbs as a row or a ⋮ menu, and the one filled action with the other formats under its caret (THEMING §"The head, if you are building a tool"). `--qmh-accent` falls back to the ink where it fell back to a grey that read as disabled, and its hover steps toward the plate.

**A clicked field draws no focus ring.** A field, a cell or a picker focused by a press keeps the edge the focus darkened and adds nothing around it; one reached by Tab draws its ring inside its edge, which reads as the edge turning accent, where the ring stood off it. Buttons and checkboxes keep their ring, and forced colours keep it on every control.

**An empty body no longer jumps as it is typed in.** A body the focus enters empty keeps the four lines it opened at until the focus leaves, so the first keystroke, and clearing it again, moves nothing below it.

**A table on a narrow screen scrolls before it breaks a word, and says that it scrolls.** A column of words is never narrower than its longest word. While columns stand past the end, a chevron over the remove's track says so and the cells fade out over a wider step, so a cut-off figure no longer reads as sitting under the remove.

**A table's rules run to the field's edge.** The rule between rows carries on across the remove's track, so the table ends where the fields above it do.

**"+ Add card" rests at the label ink.** It rested at the disabled rung and read as unavailable.

**A field's "(default)" tag waits for the field.** It arrives with the field's hover or focus, as the guidance marker and Reset do; at rest the value's step off the ink is the sign. It still describes the control.

**On a phone, a field's guidance marker waits for the field.** Where nothing hovers it rests hidden until the field has the focus, which a tap on its label gives, so the first screen no longer stands a glyph beside every label. Reset still rests drawn there.

**A phone gets a finger's targets.** On a coarse pointer every field stands 44px tall, the floors under the add, Today, reset and guidance controls grow to 44px, a section's header row does too, and the body text defaults to 16px, so iOS no longer zooms into a field it focuses. `--qm-font-size` still sets the size. A mouse sees no change.

**An empty body says what it is for.** Where the card's kind declares a `body.description`, an empty body ghosts it in place of "Write…", so a reader sees what the quill means the body to hold. A body `default:` and a `bodyPlaceholder` still win.

**The preset's chrome reads in the page's face.** `.qm-label`, `.qm-control` and `.qm-status` take `--qmh-font`, the sans face, where they took the mono one; `.qm-readout` stays mono and tabular. `.qm-status` reads as a sentence at the label size rather than in tracked capitals.

**A field's edge rests light and deepens where you work.** The box round a field rests at a fifth of the ink and deepens to 3:1 against the card under the pointer or the focus, as a table's cell does; with `prefers-contrast: more` it rests deep. A list of text or numbers draws as one box, its rows parted by a shared edge, and a table's rules take the same line as a field's edge.

**A written body ends on its last line.** The four lines a body opens with hold only while it is empty, so a one-line postscript stands one line tall.

**A body reached by Tab rings its part of the card.** The focus ring runs inside the card's edge around the body, its top in the space above it, and the text inside stays unboxed and does not move; a body focused by a click draws nothing but the caret, as a field does. On an empty body the slash hint, "Type / to insert", takes the place of the "Write…" invitation while it has the focus; a body `default:` stays drawn.

**A card with a body opens with its panels closed.** Its fields and section headers lead into the body; a card without one still opens its first panel.

**The cards stop where a body's lines do.** In a wide editor the stack keeps to the width at which the wells and the body's lines end on one edge, centred, where the wells ran past the paper. A host that wants the cards full width sets `padding-inline` on `.qm-editor`.

**A card's body takes a reading face of the host's.** `--qm-font-paper` sets its face and `--qm-font-paper-size` its size; fields and controls keep `--qm-font`, and a host that sets neither sees no change.

**A list's add chip names its list.** Under a list's rows it reads "+ Add" and is named "Add to Enclosures", so a screen reader hears which list it adds to. `arrayAddTo` words the name.

**A field rests on the card's own fill.** It drew a darker fill under its edge, a tint under every value that the edge already finds, and one a table's cells, resting without it, did not share.

## v0.51.0 - 2026-12-11

**A table in a card's body keeps one-line cells.** The body's four-line opening height reached every cell of a table inserted in it, each cell being an editable of its own, so an empty table stood four lines to the row.

**A date's year is written once its four digits stand.** Each digit typed into the year was written as a year of its own, so the document read year 1, then 19, then 199 on the way to 1999, and a field left on one kept it. A `31` typed over February's day did the same from one segment back: no February day starts with 3, so the field moved on and the 1 became the year. A year under four digits now stays in its segment, and leaving on one puts the date back.

**A preview click on a property of a record lands it clear of the pane's edge.** A caret placed in a text property of an `object` field, or in a row's, kept 5px under it where a field's own leaf keeps a line, so the box it landed in stood cut by the foot of the pane.

**A card's body reads as its page.** It is set one step larger than the fields, opens four lines tall where it opened at one, keeps its lines to a reading measure in a wide card, and stands clear of the fields with no rule above it.

**A `layout: table` array draws as a table.** A cell rests as its value with no box, under a header and between row rules; the row in use takes a faint fill, the cell under the pointer an edge, and the focused cell the ring. A cell with an error or a review item keeps its box. The picker's chevron, the remove and an empty date's segments show with their row, and always where nothing hovers. A plain ↑/↓ moves down a column, from a wrapped cell once the caret is on its first or last line. Cells pasted from a spreadsheet fill across the columns and down the rows from the cell they are pasted in, adding rows up to `max:`, as one step ⌘/Ctrl+Z takes back; text a column's type does not hold leaves that cell as it was. A switch column no longer shrinks under its switch in a narrow pane. The table stands on its field's edge with no line beside it, so its text lines up with the fields around it, and a row's drag grip shows over the start of its first cell with the row; on a touch screen the grip keeps a column of its own. No schema or `ui` change.

**A picker shows its options as words.** A member draws humanized, as a field's key does, so `net_30` reads "Net 30" and `due_on_receipt` "Due on receipt", in the list and on the closed control; the value written is the member itself. A host that matched an option by its text matches it by `data-value` instead.

**The "Default" tag stands beside the label, as "(default)".** At the row's end it read as a column header over the control. "Reset", once the field is written, keeps its place at the row's end. A host that overrode `fieldDefault` sets its own parentheses.

**A list's "+ Add" stands under its last row, where the new row lands.** A list with no rows keeps it on the label line. The count beside it ("9 / 12") draws only once the list is within a quarter of its `max:`, and always at the cap, where it says why Add is disabled.

**A pane's scroll tail is a dial, `--qm-tail`.** It is `40vh` unless set, as before. A host that draws something over the pane's foot taller than that sets the tail to at least its height, so the last card scrolls clear of it; the undo toast keeps its place at the pane's foot, the tail being its slot.

## v0.50.0 - 2026-12-09

**Writers can add images, where the host passes an `attachments` store.** A pasted PNG or JPEG lands in a block prose leaf as an image the editor draws, under the key the store mints for it, and an `image` field takes a picture through its own picker and an alt text beside it, written as `{src, alt}`. `createWorkspace` takes the same store, and opens and updates the session holding the bytes each key the document names; a key the store holds none for, or whose bytes the session refuses, is asked again after the next edit, and never holds back the keys beside it. A selected picture shows its alt text in an input, which Enter reaches. A picture alone in its paragraph draws as a block no wider than the leaf, and one beside text is one em tall, as a render draws them; a pasted picture lands where it was pasted, even while the writer types on, and a paste from Excel or Word stays text though it carries a picture of that text. A picture the store refuses lands nothing and reports `image-refused` through `onError`. The key the store answers is an attachment key, a relative path such as `images/2f9c.png`; a store that answers any other string lands nothing and reports `image-key-invalid`. Without a store an image draws its tag, an `image` field shows its key read only, and a pasted file lands as nothing. Needs `@quillmark/wasm` 0.149.

**A content image beside text no longer breaks its line in the preview.** The fix is in `@quillmark/wasm` 0.149.

**`<Preview>` shows a new session in place.** Passing it another `session` now repaints the pages from that one, keeping the zoom, the scroll and the followed caret, where it used to report `rebind-ignored` and keep the old one, so a host had to remount it with `{#key session}` and the reader lost their zoom and place on every reopen in another quill. `createPreview`'s controller has the same verb, `setSession`. The other props still bind once.

## v0.49.1 - 2026-12-05

**The last "Add card" is the strip between cards with its label in it.** It is the same full-width row, resting dim and filling on hover or focus as every strip between cards does, in place of an outlined pill sized to its words.

**A card's automatic title can be selected and edited in place.** It is the title box's placeholder, drawn at the ink a typed title takes, so it read as text that took no caret or selection. Focusing the box now puts it there as text, selected, and leaving it unchanged writes nothing.

**The undo toast stands at a pane's foot.** In a pane it rested at the end of the cards whenever they ended above the pane's foot, as they always do scrolled to the bottom, covering the last "Add card" and scrolling with the stack. It now stays pinned at the foot wherever the pane is scrolled.

## v0.49.0 - 2026-12-03

**Breaking:** the engine peer is `@quillmark/wasm` 0.147 or later, in place of `quillmark`, which on npm is now the CLI. Install `@quillmark/wasm`, import `init` and the handles from it, and exclude it from Vite's `optimizeDeps` where `quillmark` was excluded.

**The preview locates a followed caret once a frame.** `focusPosition` ran `session.locate` on every caret move the editor reported, which is every keystroke, at a cost that grows with the page count. Moves within one animation frame now share one locate at the latest place, and a recompile before the frame locates in its place.

## v0.48.0 - 2026-12-02

**A card offers a body only where its kind's schema carries `body`.** Breaking: its `quillmark` peer is `>=0.146.0-0`, where a kind takes prose only when its `Quill.yaml` declares `body:` and `body.enabled` is gone. A card whose kind no schema knows keeps its body.

## v0.47.0 - 2026-12-01

**Breaking: the engine peer is `quillmark` 0.144 or later, in place of `@quillmark/wasm`.** The engine publishes under the name it carries on crates.io and PyPI, and `@quillmark/wasm` receives no release past 0.143. Install `quillmark` and import from it; a host holding both names holds two copies, whose handles each refuses from the other.

## v0.46.2 - 2026-12-01

**The preview reports a read of the session that throws.** A click on a page, a caret the preview follows, a hop to a field and a wash read the session outside a paint, and once the build has trapped, as every read of a session throws from `@quillmark/wasm` 0.142.2, the error reached no handler of the host's. Each now reports `paint-failed` with the trap as its `cause` and shows the pane's failure message, so a workspace ends `trapped`.

**A workspace whose session throws the trap on a read ends `trapped`.** Where a build that trapped elsewhere makes the session's readers throw, a state change read the trap off `warnings` and threw it to the host; it now ends the workspace as every other trap does.

## v0.46.1 - 2026-12-01

**A workspace whose open is refused under an open review waits for the next edit.** It opened again at once, without end, while the editor held an open review and the engine refused the document, which froze the page.

**`ws.dispose()` resolves where the build refuses the session's free.** A build that trapped may refuse it, and the dispose rejected, so a host that freed its document after the dispose never did.

**An open record's vertical runs past its summary.** A list record draws its nesting line on the row, over the summary and the subform under it, where it started under the summary and read as the list's; the summary's chevron stands one rung off the line, open or closed, as a section header's does, so the record's fields are unmoved and its title is 7px nearer the row's edge.

## v0.46.0 - 2026-11-30

**Breaking: `@quillmark/wasm` 0.142.1 or later, which latches a backend trap.** The engine now rejects every call into a build that trapped with that trap, so the workspace keeps no latch of its own: one standing, one created after the trap, and one whose host caught the trap outside it, in its own `engine.render` for example, each end `trapped` at their next call into the build.

## v0.45.0 - 2026-11-30

**Breaking: the preset no longer draws an app's chrome.** `.qm-app-header`, `.qm-app-title`, `.qm-app-footer` and `.qm-app-primary` are removed from `@quillmark/svelte/preset`, with their section of `THEMING.md`; a page that wore them styles its own bands, which read `--qmh-*` like the rest of the preset.

**Breaking: `beginPrint` and `Printing` are removed.** A shell that printed through them prints the bytes of `ws.render('pdf')` from a frame or tab of its own.

**Breaking: `backendTrapped` is removed.** A host reads a trap from the workspace's `trapped` status, which a workspace created after one starts in.

**`CUSTOMIZING.md` is folded into the README.** What a consumer can change without forking, at two depths, theming and wording the surfaces and writing a shell on `createWorkspace`, and what is closed and why, is the README's §Customizing; the package no longer ships `CUSTOMIZING.md`.

## v0.44.0 - 2026-11-30

**Breaking: the root exports everything, and `/visual` and `/core` are removed.** `@quillmark/svelte` exports everything a page mounts: `VisualEditor`, `Preview` and `createPreview`, every review and wording export `/visual` carried, and `init` with the address and error types `/core` carried, so a page writes one import. An import from `@quillmark/svelte/visual` or `@quillmark/svelte/core` moves to `@quillmark/svelte`, or to `@quillmark/svelte/preview` on a page that only displays a document, which now exports `init` and the address and error types too. The root carries the surfaces' stylesheets, so a worker or a server that imported `init` from `/core` or the root, and mounts no surface, imports `init` from `@quillmark/wasm` instead. `/preset` is unchanged.

**`createWorkspace` packages the glue a shell writes over the two surfaces.** `createWorkspace({ engine, quill, doc, editor, preview })` opens the session behind the editor, compiles a structure edit at once and a prose or field edit once 120 ms pass without another, merges the diagnostics for the editor's `diagnostics` prop with any of the host's own, compiles the editor's open review as a projection for the preview and falls back to the document where it does not compile, bridges the caret both ways through the handler objects `ws.editor` and `ws.preview` and through the projection's map, takes a write of the host's own with `ws.wrote(structural)` and runs the pending compile with `ws.flush()`, writes the document in hand as a file with `ws.render(format)`, never a proposal the reader has not accepted, ends at a backend trap with the `trapped` status, latched for the process and read with `backendTrapped()`, and with `ws.dispose(unmounted)` frees the session it opened once the surfaces have unmounted. It frees neither the quill nor the document, which the editor mounts over as `ws.doc` and `ws.quill`. It is opt-in: `<VisualEditor>`, `<Preview>` and `createPreview` are unchanged. Beside it, `beginPrint()`, called on the press, prints a PDF once it is rendered, from a hidden frame or, where the browser cannot print one there, a tab.

**`CUSTOMIZING.md` ships with the package.** It says what a consumer can change without forking, from configuring the quillkit app through theming and wording the surfaces to a shell on `createWorkspace`, and what is closed and why.

## v0.43.0 - 2026-11-29

**Breaking: `@quillmark/wasm` 0.142 or later.** The peer floor moves from 0.140 because the editor reads a card's `$id` with `doc.cardId`, where it serialized the card; 0.142 also resolves an unquoted YAML value by the 1.2 core schema and merges no `<<` keys.

## v0.42.0 - 2026-11-24

**Breaking: the entries export only what a consumer builds with.** `/visual` no longer exports `createField` or its `CreateFieldOpts` and `FieldController` types; `/core` and the root no longer export `fieldPathForAddr` or `addrForFieldPath`; and `/preview` and `/visual` no longer export `DEFAULT_PREVIEW_STRINGS` or `DEFAULT_VISUAL_STRINGS`. A surface's `strings` stays partial, its unset keys the package's English, and a host holding an `Addr` names its place with the Document's `pathFor`.

**A change inside a collapsed record opens its row.** A step, an answer moving on, or `revealReview` to a change in a closed row of a list of records left the row closed, so the change showed only as a mark under the row's head; only a reveal that took the focus opened it. Every reveal now opens each collapsed row the change is under, as it opens a closed panel, and takes no focus unless asked.

## v0.41.0 - 2026-11-21

**Each review action has one key, and the answer card shows Accept's alone.** `REVIEW_KEYS.acceptAlt` is removed, so ⌘/Ctrl+Alt+Enter no longer accepts. With the focus on the answer card, Backspace, Delete and the arrows do nothing, where they dismissed and stepped: the review keys answer there as everywhere, and Enter presses the focused button. The Dismiss button drops its key hint and carries the key as its tooltip.

## v0.40.0 - 2026-11-21

**The `@quillmark/wasm` peer floor is `>=0.140.0-0`.** The editor reads a card kind's schema off `quill.schema` beside `main`, where it read `quill.schema.card_kinds`, so under an older wasm it finds no kind: every card draws its recovery shell and none can be added (Quillmark's 0.139 → 0.140 migration).

**Enter at the start of a heading in a list opens a plain item above it.** The new item above took the heading's type, so pressing Enter before a heading item left an empty heading bullet where a paragraph opens outside a list. It now opens a paragraph item, the heading moving down with the caret.

**A step to the next change brings its answer card into view.** A step scrolled for a fixed room under the change, about half the card's height, so a change near the pane's foot could land with its card below the fold, and a change in a long paragraph with its card under the paragraph's last line out of sight. A step, `revealReview` and an answer key's first press now scroll for the change and its card as the card stands.

**The answer card stands under the field it answers in a shared row.** A change in a field or a property sharing its row with others put the card at the form's right edge, under the row's last field, so it read as that field's even when the change was in the first, and ⌘/Ctrl+Enter answers the change the card is on. The card now keeps to the right edge of the change's own field, reaching past it only as far as the card is wide; a field on a row of its own keeps the card at the form's edge as before.

**Dismiss is ⌘/Ctrl+Alt+Backspace, and ⌘/Ctrl+Backspace is always a delete.** `REVIEW_KEYS.dismiss` is `Mod-Alt-Backspace`, where it was `Mod-Backspace`, beside the steps' `Mod-Alt-ArrowDown` and `Mod-Alt-ArrowUp`. ⌘/Ctrl+Backspace deletes a line or a word in a field and removes a collapsed record from its header with a review open as with none, where it dismissed the current change unless the reader had just typed.

**⌘/Ctrl+Enter is the review's alone, and Alt+Enter is the field's.** Accept answers alike in every field, and `REVIEW_KEYS.acceptAlt`, `Mod-Alt-Enter`, accepts too. Three field keys move off ⌘/Ctrl+Enter to Alt+Enter: `LIST_KEYS.task` ticks a task item, a list element of several lines takes its sibling, and a code block is left. ⌘/Ctrl+Enter in a field does nothing with no review open, a one-line list element included, where it took a sibling as a bare Enter does. A writer who ticked a task or added an element with ⌘/Ctrl+Enter presses Alt+Enter.

**An answer key means the same while you type.** Typing still puts the card aside, and the first press of either answer key brings it back for the next to answer; neither key is the field's own in between, where dismiss was a delete and accept in a task item a tick.

**The answer card's own keys are bare, and the focus rides it.** With the focus on the card, reached by Alt-F10, Backspace or Delete dismisses and ↑ and ↓ step, beside Enter on its buttons. The focus stays on the card from change to change and goes back to where it was on Escape or the last answer, where every answer handed it back.

**A held answer key answers once.** Holding an answer key answered the current change, then each next one as the key repeated, through every change in view. A repeat now does nothing.

**An answer key is not heard under a modal.** With the focus on a dialog's button, ⌘/Ctrl+Enter accepted the change behind the dialog. While `[aria-modal="true"]` or a modal `<dialog>` that does not hold the editor is on show, a review key is the dialog's wherever the focus is, on the page behind it included.

**A text box the host marks `data-qm-review-keys` hands the review its keys.** Left empty it hands over every key: accept, dismiss, the steps and ⌘Z for an answer. Set to names (`accept dismiss next previous undo`) it hands over those alone, so a chat box holding a draft can hand over the answer keys and keep its own undo. `reviewKeysHeard(target, root?, key?)` is exported, so a host's own review chord, such as an Accept All key, is heard where the editor's are. Any editable counts as a text box, `contenteditable=""` and `plaintext-only` included.

**An answer key at a showing card is always the card's.** A proposal that could not be written left the key to the field. The key now does what the card's button does, and goes no further.

**Alt-F10 reaches the card while you type.** It did nothing while typing had the card aside; it now brings the card back, scrolling it into view if needed, and puts the focus on Accept. A press that only brings the card back rings its key's hint on the card, so the next press reads as the answer.

## v0.39.1 - 2026-11-18

**The answer card stays below its change.** It turned above the change whenever a scroll left no room under it, so scrolling moved it across the text, under a pointer about to answer, for room the next scroll took away. It now stands below, or beside a short last line, and scrolls out with its change; only a change too tall for the pane to show with its card still pins it at the pane's foot. An answer key now answers only while the whole card shows, the first press otherwise scrolling the change and its card back.

**A click, a tap or a Tab into a list's row or a record's text cell makes its change current.** The rule v0.39.0 brought to a field's own text reached only a top-level leaf: a row or cell drawing a change of its own named it only on a press on its struck or tinted words, so a click on the rest of a row or cell, such as the empty space in a memo's Memo from, left the answer card on another field.

**Typing in a long body no longer costs what the body holds.** A text edit inside one block commits as one splice against the hash of the field's last write, and the leaf holds the value it sent, where each keystroke diffed the whole field in the core and read it back twice. On a 48,000-character body a keystroke's commit falls from 23 ms to 6.6 ms in node; the rest is the core's own write. Structural edits, and a field another writer changed, commit as before.

## v0.39.0 - 2026-11-16

**A click, a tap or a Tab into a field makes that field's change current.** Before, only a press on the struck or tinted words did, or the focus entering a text field with one proposal, which named its first run wherever the caret landed, so clicking into a paragraph of the body or a long field, or onto a list's unchanged row, left the answer card on another field. Arriving in a field now names the change on the line or row arrived at, else the nearest change in the field, unless the card is already on one of the field's; moving the caret by key names a change on entering its line.

**A jump to a field shows its label.** `focusField`, `revealField`, a landing in a card just added, a preview pick that lands no caret, and each review step and reveal scroll the field's label into the pane with its target wherever the two fit, the target alone where they do not, and stop clear of the pane's edges. Before, a jump up the pane stopped with the field's box at the top edge and its label just above it, out of view. A caret placed in prose scrolls as it did.

**A review opens on its first change in view.** The editor made the first change current without scrolling to it, so on a phone it could stand behind the host's panel and under a desktop's review bar, and Next went on past it; it now scrolls the first change clear of the host's chrome, as a step does.

**A card a proposal adds reads in full, at AA contrast.** Its body is at the ink and no longer cut at three lines, and its tag and field names step toward the ink over the review tint, so each holds 4.5:1 at rest and under attention in both themes, where they stood at the label ink near 2.4:1 over the dark theme's lit tint.

**`reviewRevised` keeps a held review on the paragraphs it read across a whole-document revise.** A revise keeps a field's first block id on whichever block it puts first, so a paragraph written above the first one, in Markdown or another source view, took the id a proposal named: the proposal drew over the new paragraph as outdated, and accepting it removed that paragraph and left the rewrite beside the one it read. A host that holds a review through a revise hands the items, the document as it was and the document revised to `reviewRevised`, and draws what it returns: an item naming the first block names the block that now holds it, as `proposalsBetween` reads one.

## v0.38.1 - 2026-11-16

**Blocks an answer adds above the body's first block are one insert ahead of it.** `proposalsBetween` proposes them as an `insert` before the first block, which stays as the reader has it, where the store's rewrite keeps the first block's id on whatever block it puts first and they read as the first block rewritten plus that block added back after it: a heading added at the top drew the first paragraph struck and, accepted alone or by `answerReview('all', 'accept')`, removed it. A block the editor writes above the first now hands the first block's id on to the block that held it, and a rewrite that changes a block's kind, a paragraph into a heading, keeps the block's id in the editor as the store does, so a proposal naming that block still draws after either is taken.

**A bullet a proposal adds lands at the depth it was written.** An item added under a bullet with no children nests under it, one added ahead of a bullet's children opens its sub-list, and one written back out of a nested list joins the outer one, both as drawn and on Accept. Before, the leaf read the Markdown the store spells a nested block in, indented two spaces per list, as a sibling at the top level, or as a code block two lists deep; a word edit of a bullet two lists deep was drawn as the bullet struck and a code block added.

**A row a proposal adds to an empty table or list of records is drawn.** A list of records or a table holding no rows hid its rows whole, so a member proposed into it, a memo's first additional signer or a showcase's first contributor, drew no row and no answer card while the review counted it and the preview showed it; only Accept All could take it.

**Members a proposal appends past a list's end stand in the answer's order, whatever order they are taken in.** Each lands in front of the members its run's later appends already wrote, so taking an answer's third new reference before its first writes both, in order, where they took one slot and the list kept one; the rows still open draw where they would stand.

## v0.38.0 - 2026-11-15

**A body rewritten whole is the answer, whatever order its proposals are taken in.** The blocks a proposal adds take ids of their own, where they wore the ids of the answer they were read from, so one standing ahead of a kept block of the same id took that id: over a template, accepting a whole-body rewrite, or each of its items in turn, removed an added paragraph in place of a template bullet, which stayed.

**Writing in a card under a proposed removal outdates the removal.** A reader's edit to a field or the body of a card after its removal item arrived marks the removal outdated: the answer card says it changed and `answerReview('all', 'accept')` leaves it open, so the card and what was written in it stay; the removal's own Accept still takes the card out. The removal's strike now falls on the card's values alone, leaving an empty field's hint, such as a date's `mm / dd / yyyy`, and a button's label, such as Today, unstruck.

**A text field draws its proposal as words, whatever its kind and wherever it sits.** A `text` or `richtext` field of any shape strikes the words a whole-value proposal takes out and tints the ones it writes in its own leaf, inside a record or a list as at the top of a card: a memo's recipients or signature block as `richtext` lines, and a revision's rationale as `richtext` blocks, list items included, where each showed the proposed value under a tint with nothing struck.

**`proposalsBetween` proposes a field of lines one run of changed lines at a time, wherever it sits.** A `text` or `richtext` field of one line or of lines takes one item per run of lines the answer changes, each the value read with that run alone written, runs at most two unchanged lines apart one item, and the leaf draws each run as words and takes it alone. A top-level `richtext` of `lines` took one item per paragraph, so an addressee added above the rest read as the first line rewritten plus that line added, and taking only the first dropped an addressee; a field inside a record took one item for every change at once.

**`proposalsBetween` proposes a field of paragraphs inside a record one paragraph at a time.** A `richtext` field of `blocks` inside a record or a list, a revision's rationale or a résumé entry's details, takes one item per paragraph the answer changes, each the value read with that paragraph alone written, as the body does. A paragraph added or taken out is one item, the paragraphs below it unchanged. Before, every change to the field was one item. A value holding a list, a heading or a table is still one item.

**A member a proposal puts into a list before its end is one item, drawn where it would stand.** `proposalsBetween` proposes members added anywhere but a list's end as one item, `FieldProposal.ahead` naming the member they go in front of, and the list draws them as new rows there. Before, every member below the insert was proposed rewritten, so adding an addressee above three recipients made four items and taking only the first dropped one.

**`enumOptionAllowed` reaches an enum inside an object field.** The hook is asked for an enum property of a field's object subform, at any depth and as a plain enum or a variant, with a third argument `steps` naming the properties from the field down to it (`['level']` for `classification.level`), and `enumDisallowed` draws its refused options as it does a field's own. A field's own enum control is asked with `steps` absent. An enum inside a list or matrix cell is still offered whole.

## v0.37.1 - 2026-11-14

**A checklist's held item rests as one line.** A ticked item with details shows its name, then the first line of words its details hold in the label ink, and a chevron that opens them in the item's own column, so no other item moves. Ticking or adding an item opens it, and so does a proposal or an error on one of its details.

**The answer card keeps one edge, and stays out of the next field of a shared row.** The card is right-aligned to the form's edge on every field, where a field in the left half of a row took it at its own edge and Accept moved sideways from change to change. A change in a field or a property that shares its row, a group's left column or a table's cell, took the card beside its line over the value of the one after it; the card stands beside the line only where it fits the change's own slot, and under the row otherwise.

**An open change at rest stands back from the current one.** A control or a row under a proposal has a dashed edge at rest and a solid, heavier one when current, where both were solid, and the resting tint is 12% of the review hue, down from 20%.

**Every field description stands behind its info marker.** A description of 72 characters or fewer is shown in the marker's popover on the field's hover or focus, as a longer one is, where it was set in flow under the field's label with no marker. Its inline markdown still draws as marks in the popover.

**`revealReview` with `{ focus: true }` focuses the control drawing a change inside a field.** For a change to a place inside a field, such as an object's property, the focus lands on the control at that place, where it went to the field's first control and typing landed in another property than the one the answer keys acted on. `stepReview` lands the same way.

**A field of lines is single spaced.** A `text` or `richtext` leaf of `shape: lines` sets its lines flush, as the page prints them, where each line Enter opened stood off the last by the gap between the body's paragraphs. The leaf carries `data-qm-lines`, which `prose.css` keys the rule on.

**An element of a list holds the lines its `items` declare.** A list whose `items` declares `shape: lines` or `blocks` mounts each element as its scalar field of that shape mounts, where every element edited as one line and one holding a line break was held read-only. In such an element Enter breaks a line and ⌘/Ctrl+Enter inserts the next element, and a paste of several lines stays in the element; a list of one-line elements keeps Enter's insert, split and the paste into rows.

**A list of one element draws no drag handle.** A record's row, a table's row and a line stand without the grip, its tip and its grab cursor while the list holds nothing to move them past, and draw it once a second element is added. Alt+↑/↓ is unchanged.

**A drag handle comes up on the row the pointer is over or the focus is in.** It rests hidden otherwise, on a device with no hover as well, where every handle stood drawn.

**A list row's remove comes up with the row as its drag handle does.** The × rests hidden until the pointer is over the row or the focus is in it, where it rested faint on every row; it keeps its place, its name and its tab stop, and rests drawn on a device with no hover.

**A closed record in a list is titled by what it holds.** A collapsed element whose record has a one-line text cell shows those words alone, without the `Item N` before them; one with none, and every open element, keeps `Item N`. The element's accessible name keeps its number.

**A checklist's "Add to …" box draws its + inside the box.** The box spans the list's width with the glyph at its start, where the glyph stood outside it in the ticks' column.

## v0.37.0 - 2026-11-14

**On `@quillmark/wasm` 0.138.** The peer range is `>=0.138.0-0`. A field's line shape is read from the schema's `shape`, absent on one line, `"lines"` or `"blocks"`, where it was read from `multiline`; a quill that still spells `multiline:` loads through 0.138 with a warning and draws as before. A newline inside a paragraph of Markdown is a line break there, so a body or a `richtext` value hard-wrapped in its source opens with a break at each wrap (Quillmark's 0.137 → 0.138 migration).

**A `richtext` field of `shape: lines` edits as formatted lines.** The leaf holds paragraphs and line breaks with every mark, bold, a link, a font, and no list, heading, quote, code block, table or image: Enter opens a paragraph, Shift+Enter a line, and `1.` or `-` typed at the start of a line stays the text it is, as the engine reads it. Pasted text lands literally, a newline a line and a blank line a paragraph. There is no slash menu, and Tab leaves the field. A value holding a block the shape does not is held read-only under the note a one-line field shows, where a field declared this way drew the block editor and its write was refused. `createField` takes `paragraphs` for it, beside `inline` and `plaintext`, and `linesSchema` is exported.

**A review item can say why, and belong to a group.** `ReviewItem` takes an optional `note`, which the answer card shows above its answers cut to one line and names as the card's description, and an optional `group`, a name of the host's. `stepReview` takes `{ group }` to step through that group's items alone, and `answerReview` takes `{ group }` to answer them, accepting none outdated as `'all'` does. `proposalsBetween`'s fourth argument takes `{ mint, label }`, `label` returning each item's `note` and `group`; a function there is still `mint`. `ReviewLabel` and `ProposalsOpts` are exported.

**A table's row and a line of a list move by a drag handle.** A row of a `layout: table` array and an element of a list of lines or scalars draw the grip a record's row draws, coming up with the row under the pointer, where they moved by Alt+↑/↓ alone. A table's grip stands in a first track pinned to the start of the box the table scrolls in, as its remove is pinned to the end, so it stays in reach when the table scrolls sideways.

**A table's text columns share the field's width.** A column of text or prose cells takes a share of the width the field has, where each stood at a fixed width and a table of three such columns scrolled sideways in a form narrower than about 715px. A prose column's floor narrows to its share before the table scrolls, so the columns fit down to about 7rem each, and a column of an enum, a date or a number still rests at its content.

**Accepting several removals from one list takes each member out.** A removal whose index stood past the end of the list once an earlier removal was accepted found no member to take: accepted with the rest it was answered and its member left in the list, and accepted alone after the others it stood outdated.

**The pointer no longer moves the answer card.** The current change is named by a press, the caret, a step or a reveal; the pointer resting on a change made it current after a dwell, so the card moved under a pointer lying still when the page scrolled beneath it. `createField`'s `onReviewPoint` reports the caret alone and takes the id alone, and the `ReviewVia` type is gone.

**Dismiss is ⌘/Ctrl+Backspace, and an answer key answers only a change in view.** `REVIEW_KEYS.dismiss` is `Mod-Backspace`, where it was `Mod-.`, beside accept's `Mod-Enter`. With the current change scrolled out of the pane, the first press of either key brings it back and the next answers it, where a key answered a change the reader could not see. While the reader types in the editor, where the answer card steps aside, both keys stay the leaf's own, so ⌘/Ctrl+Backspace deletes and ⌘/Ctrl+Enter ticks a task until the pointer moves or a step brings the card back. A host that prints the chords by hand prints the new one; `editorShortcuts` and the card's hints carry it.

**A review item can name its card by `$id`.** `card` on a field, block or removal item and `afterCard` on an added card name the card by its `$id`, wherever it stands, where the path's index, `remove` and `after` name it by its place when the list was set. `proposalsBetween` fills them in, so its list holds over a document whose cards were added, removed or moved since the snapshot: each item is drawn on its own card, and one whose card is gone is `undrawn` where it was drawn on the card that took its index.

**Every text surface names itself to assistive tech.** A prose leaf, a list row's text and a table cell are textboxes, one-line or multi-line as they edit, where they were unroled `contenteditable` regions carrying a name. An enum's list is named by its field, and its divider no longer stands in the list as a separator. The link prompt's address box is named _Link address_, where it took the Link button's name and chord. The Today toggle states its `T` key. `VisualStrings` gains `fieldGuidance`, the guidance marker's name, and `linkAddress`.

**Key hints, the link prompt and the preview's own text read in the theme.** The answer card's key hints are drawn in their button's ink, where they were faded under contrast. The link prompt's address and placeholder take the theme's ink, where they took the browser's black and grey. The preview's empty and error messages stand centred at label size, the empty one in the label ink and the error in the danger hue, and a focused preview pane draws the package's ring inside its edge. The recovery shell's kind picker is drawn as every other input, with the package's focus ring, and a disabled chip no longer darkens on hover.

**A screen reader hears a problem when it appears.** The editor keeps one hidden status region and says in it the errors the page draws, once they have changed and held still: one error with its field's label, several as a count and their fields, and the last one clearing once. A field's own list was a status region inserted with its text already in it, which a screen reader may not say; it loses the role and stays its control's error message. The errors a document opens with are not said. `VisualStrings` gains `diagAnnounced`, handed each error's field label and text. The preview says a failed paint, the pages running out, and the pages standing again after either, where its message carried no role; a recompile over a page that still fails says nothing more. `PreviewStrings` gains `restored`, default _Preview restored._

**A field's guidance marker waits for its field.** The ⓘ beside a described label is hidden until the pointer or the focus is anywhere in its field, label or control, and holds its place meanwhile, so nothing shifts as it arrives. It stays while its guidance is open, ⌘/Ctrl+/ raises guidance from the control as before, and on a screen with no hover it rests drawn. It stood at rest beside every described label.

**A date field is one Tab stop.** Tab enters a date on its first segment and leaves from whichever segment the focus is on; ← and → walk the segments, and one step past the last reaches **Today**, which is out of the tab order. Each segment and the toggle were stops of their own, four to a date and six to a date and time.

**The tips card's Dismiss draws a close glyph**, where it drew the bin a card's delete draws.

**Every add control draws its own `+`.** `arrayAdd` defaults to `Add`, where it was `+ Add`: the chip draws the glyph, as the add-card strip does ahead of `addCard`, so a `strings` value is words alone and is the control's accessible name. A host that overrode `arrayAdd` with a leading `+` drops it.

**Assistive tech can tell one card from the next.** A card's section is named by the title its header shows, so each card is a region, and its title input is named for its card through `cardAction`, `Card title, Findings`, where every card's read `Card title`. A recovery shell is named by its kind and a proposed card's preview by its tag and title. The main card stays unnamed.

**A control that draws only a glyph names itself in a themed tooltip, and its shortcut is no longer part of its name.** The card controls, the format bar's buttons, a list row's remove and drag handle, a checklist item's remove and the table's grips, add bars and alignment toggles showed their name through the browser's `title`; they now raise one small tip in the editor's own surface, type and colours, after the pointer rests on them or at once under keyboard focus, gone on a press, a key or a scroll. Where a control has a shortcut the tip draws it after the name, and the control states it to assistive tech as `aria-keyshortcuts`, both read off the key binding. The tip is hidden from assistive tech, which reads the control's name as before.

**The defaults of `formatBold`, `formatEmphasis`, `formatUnderline`, `formatStrikethrough`, `formatCode`, `formatLink`, `formatNumberedList`, `formatBulletedList` and `arrayDrag` are the name alone**: `Bold`, where it was `Bold (Ctrl+B)`, and `Drag to move`, where it was `Drag to move (Alt+↑/↓)`. A host that overrides one of these with a chord inside it should take the chord out, or the tip shows it twice and a screen reader hears it in the name. `formatAnchorTitle` is removed from `VisualStrings`; nothing drew it. The font picker and the table's Merge and Split buttons, which draw their own words, no longer carry a hover title.

**A proposed removal stays readable.** A list row, a record row or a table row a proposal takes out has its values struck at the label ink, as a struck word is in a paragraph, where they stood at half opacity. A card a proposal takes out keeps its own ground and its labels at their ink, its field values and its body struck the same way, where the whole card was drawn at half opacity with nothing struck. A switch or a tick in a removed row keeps its state as drawn. A table a proposal takes whole out of a body is struck cell by cell, where it was faded.

**Label ink holds its contrast on floating surfaces.** Over a menu, a popover, the answer card, a tooltip, the Tab hint beside a body and the preview's zoom pill, the label ink lifts by the step the raised surface takes off the card. In dark mode the answer card's **Dismiss**, a field's guidance, the slash menu's tokens and an enum list's _Default_ tag read as a label does on a card, where they fell to about 4.1:1; over a white card nothing changes, and a palette pinned through `--qm-bg` and `--qm-fg` takes the same step. Under a menu's cursor the row's token or tag steps to the ink.

**The undo toast's action is drawn as a chip.** _Undo_ stands at the ink and the chrome's weight, where it was heavier than the notice beside it and lighter in ink, in the accent grey. Under forced colours it takes a chip's edge.

**Cards hold their edges in forced colours.** Under `forced-colors: active` a card draws a line around it, which the dropped fill no longer can, and a card's automatic title reads in the text colour, where it read as disabled grey.

**A proposal for a cell of an unticked matrix member is drawn.** It was reported open with nothing on the page marking it; the member now shows ticked, as taking the proposal leaves it, with the cell marked under its columns, and unticking the member turns the proposal down.

**A number field's own undo back to its default leaves it unset.** Undoing an edit in a number field back to the default it showed unwritten left the default written, tagged with a reset; it now unsets the field again, as a text field's undo does.

**`VisualEditor` exposes `revealField(field)`.** It opens the group holding a mounted field, scrolls it to the nearest edge of the fold and plays the arrival wash, without focusing it. A host lands on a field this way on a touch screen, where `focusField` raises the on-screen keyboard.

**A review's order no longer waits for the page.** `onReviewDrawn`'s `open`, `stepReview` and `answerReview` take their order from the document's own layout, where they read it off the page: an item whose control had not mounted yet was last until it had. Proposals for the cells of a collapsed row come in the order the open row draws them, where they came in the list's.

**The answer card stands clear of the change's whole paragraph.** It sat under the line holding the change, over the lines of its paragraph after it; it now sits beside the paragraph's last line where that line ends short of it, else below the paragraph, or above it where there is no room.

**The answer card on a one-line field stands inside the field.** Beside the field's text, centred on its line, where it stood under the field over the next field's label; where the text reaches the card it still stands below. The card's key hints are hidden on a screen with no hover as well as under a coarse pointer.

## v0.36.0 - 2026-11-11

**A control under a proposal shows what Accept would write.** A one-line or multi-line text field, a multi-line list row and a subform's text cell draw their proposal as a word diff carried from its `before`: words the reader types beside it stay unstruck and are kept by Accept, and the proposal is outdated only where the reader's writing meets the words it rewrites. A one-line rich text field draws a change of formatting alone, the run struck and written again in its new formatting. A proposal that clears a number, a choice, a date or a switch shows the default that would print, else the empty control, where the stored value showed. A rich text cell shows the proposed content. An empty field's placeholder hides while a proposal stands on it.

**Added and removed look the same everywhere.** A list row or table row a proposal adds is drawn in the controls it would have, holding the proposed value and taking no input, where it was a line of raw text; the standing _Add an item_ row gives way to it. A row or a card a proposal takes out is ringed in the review line, its values dimmed and struck, with no tint; a removed record row and a removed card say _Proposed removal_ in their own header, and a removed card no longer gains padding. A preview of an added card lists each field it fills by name, then its body. A switch or a tick under a proposal takes the tint on its own track or square, not on the row it stands in.

**A proposal is marked in more than colour.** Words a proposal would write carry a thin line under them in every theme, a tinted control under a proposal has an edge in the review line, a step stronger on the current one, and the review line holds 3:1 in light mode, where it was under it. A control under a proposal is described to assistive tech as a proposal, with the value the field holds now: `VisualStrings` gains `reviewCurrently`. The step announcement names the field or card it lands on: `reviewPosition` takes the name as a third argument.

**A commit on a choice, a date, a switch or a checklist tick answers its proposal.** The control edits from the value it shows; committing the proposed value accepts it, and any other value is written and dismisses it. Both are reported through `onReview`, move on as any answer does, and ⌘Z takes either back, the value and the proposal together. Text and numbers keep the proposal open, outdated, as before.

**Accept all leaves outdated proposals open.** `answerReview('all', 'accept')` skips every item `onReviewDrawn` reports outdated, so it no longer writes over the reader's edit. A host passing ids passes the open ones less the outdated ones for the same result.

**`proposalsBetween` proposes a choice with variants and a checklist place by place.** A variant's discriminant and each cell of its world are items of their own, drawn on the select and in each cell, where the whole container was one item drawn over the stored value. A checklist takes an item per member it ticks or unticks, drawn on that member's tick, and one per cell of a member it keeps.

**A preview can show the page with every open proposal taken.** `VisualEditor.projectReview(target)` writes every item the editor draws into `target`, a copy of the document the host made, as accepting them all would, from the same plans Accept takes, and writes nothing to the document, raising no hook, answer or history step. It returns a `ReviewProjection`: `ids`, the items written, and `toProjection` and `toLive`, which carry a `DocPath` or a landing between the document and the copy past the cards and words the proposals add or take out; `toLive` answers `{ review: id }` for a card or paragraph only the copy holds. A host compiles the copy into its preview session and frees it, and keeps saving the document as it stands.

**A review is answered on one card, on the current change.** The editor floats an answer card on the current change, below it or above it where there is no room, scrolling out of the pane with it, with **Dismiss** and **Accept** and their keys; the buttons at the end of each proposal, a field proposal's answers and the chips are gone. One change is current at a time and stays current until another takes it: a review starts on its first change, the caret or a press makes a change current at once, and the pointer after a short dwell. Every answer to the current change, by key, card or `answerReview`, moves on to the next open one, round from the end, without moving the caret or the focus. **Changed since proposed** is said on the card. `reviewInset` is the px the host's chrome takes at the foot of the pane, which the card keeps clear of; Alt+F10 puts the keyboard on the card. `reviewAdvance` is removed.

**A field's proposal is drawn in its control.** A proposed field value, cell or list member no longer stands as a row under its control, so opening and answering a review moves no field. A line of text draws the change as a word diff in the field; a list previews a member it would append as a tinted row, named `New item` to assistive tech, and strikes one it would take out; a number strikes its figures and tints the proposed ones beside them; a choice, date or switch shows the value it would come to, tinted, and a field on its default drops its Default tag meanwhile. The answer card is the Dismiss and Accept buttons alone. `VisualStrings` gains `reviewNewItem`. `data-qm-review` on a marked control holds the ids of every proposal it marks, space-separated. `proposalsBetween` compares a list that gains members before its end member by member, and a record or list written where none was against an empty one, so each place draws its own change.

**The review keys answer the current change from anywhere on the page.** While a review is open, ⌘/Ctrl+Enter, ⌘/Ctrl+. and ⌘/Ctrl+⌥/Alt+↓ and ↑ answer and step from the preview or the host's bar as from the editor, staying out of another editor and of a text box outside this one. ⌘Z from the host's chrome outside a text box takes back the newest answer.

**A card added or taken out is a review item.** `ReviewItem` gains `{ id, add: Card, after?: number }`, a card to add after the card at that index, and `{ id, remove: number }`, the card at that index to take out, both against the cards as they stood when the list was set. The editor draws an added card as a preview where it would stand and marks a card to take out, steps through them with the rest, and on Accept writes the card as the reader's own card operation, the added card under its `$id`; `onChange` reports a `structure` change and ⌘Z takes it back. `proposalsBetween` returns `{ items }`, with the card items among them; `cards` is removed, and a host no longer writes accepted cards itself.

**No answer raises a toast.** A field's accept no longer stands on a toast; ⌘Z is the way back from every answer. `VisualStrings` no longer extends `ReviewStrings`, and `ReviewStrings` and `DEFAULT_REVIEW_STRINGS` are removed; `reviewAccepted`, `reviewAcceptTitle` and `reviewDismissTitle` give way to `reviewAccept`, `reviewDismiss`, `reviewProposal`, `reviewOutdated`, `reviewPosition`, `reviewNewCard` and `reviewRemoveCard`.

**Floating surfaces scroll with the text.** The formatting popover, the slash menu, an enum's list, a field's guidance and the add-card menu are placed in the editor's own root, which is now positioned, so a pane that scrolls carries them with what they float over instead of re-placing them after each scroll, where they trailed their anchor while the pane moved. A host that positions something absolutely inside the editor's root now places it against that root.

## v0.35.1 - 2026-11-11

**A field's guidance marker shows at rest.** The ⓘ beside a label with a description past 72 characters stands at the rung a live glyph control rests at, and comes up whole with its field's hover or focus, where it was hidden until then and a reader could not tell the field had guidance.

**A field proposal's new words are underlined in forced colours.** Under `forced-colors: active` the words a field proposal would write carry a line under them, as a body proposal's already do, since a high-contrast theme drops the tint that otherwise marks them.

## v0.35.0 - 2026-11-10

**Accept leaves plain text.** An accepted proposal is drawn no more: the underline under what it wrote, the wedge where it removed words, the mark along a field's control and the card with **Undo** are gone, and so is `'reopen'` as an `answerReview` action and the ⌘/Ctrl+. chord on an accepted change. ⌘Z still takes back the answers given since the reader's last edit, newest first, each reported as `reopen`. A host that offers to take a whole answer back keeps its own snapshot of the document from before it. `onReviewDrawn` drops `order` and `accepted`: `open` is the drawn items in document order. `VisualStrings` drops `reviewUndo`, `reviewUndoTitle`, `reviewChange`, `reviewWas`, `reviewAdded` and `reviewRemoved`, and `ReviewStrings` drops `reviewGone`.

**A review item stays on its card while cards are written.** An item names its card by index as the cards stood when the list was set, and the editor carries it through every card added, removed or moved since, by `applyCardOps` or by the reader: it draws on the card it named, and Accept writes there. A host accepting a card the answer added writes it at once, with the review open. An item whose card is gone is reported `undrawn` as `field`.

## v0.34.0 - 2026-11-10

**`proposalsBetween` makes a review list from an assistant's answer.** `proposalsBetween(quill, base, answer)` compares the document as the assistant read it with the copy it edited and returns `{ items, cards }`: block proposals with `before` for the body and block rich text fields, a proposal per record cell and list member that changed elsewhere, and the cards added and taken out as rows for the host. Card pairs and block pairs go by id, so no host writes its own diff.

**A host sets the review list once and clears it once.** The editor draws every answer while the list holds the item, so a host leaves answered items on its list and puts nothing back when one is reopened; the README states the contract. `onReviewDrawn`'s `open` names the drawn items still waiting for an answer, and the review is answered when it is empty. `answerReview` raises no toast, since under auto-accept it answers for a press the reader never made, and ⌘Z takes a batch back whole.

**Stepping through a review scrolls the pane that holds the editor.** `stepReview` brings each item into view in its own scroller and in a pane that scrolls on its own, each only as far as it must.

**A proposal can name a place inside a field.** A field proposal's path may reach a record's cell or a list's member (`main.contact.email`, `main.signature_block[2]`): it stands under that cell or row, a member past the last at the list's foot, and anywhere no control of its own is drawn under the nearest one, led by where it is. Each is accepted or dismissed alone; Accept writes the field with that place changed, and Undo writes that place alone back. In a list, `after` absent takes a member out and an index past the last appends one, and a member is found by its `before` where another accept has moved it. An item in a closed group marks the group's header.

**A proposal names blocks by their ids, and carries what its writer read.** A `ReviewItem` names blocks of a rich text field or a body by the ids `doc.blocks(addr)` reads: `replace: [id, …]` rewrites them to `after`, and `insert: { after: id } | { before: id } | 'end'` adds blocks. `before` on a `replace` is the blocks as the assistant read them: words the reader typed while the assistant answered are drawn unstruck and kept by Accept, as words typed after the proposal arrived are. A field's proposal takes `before` too. `onReviewDrawn`'s `outdated` names every open proposal the reader's writing meets: words both rewrote, a block it names gone or not the block it read, or a field no longer holding its `before`; such a proposal's chip says **Edited since**, and a host accepting on arrival leaves it open by accepting `order` less `outdated`. A proposal whose blocks are all gone is reported `undrawn` as `block`. A block the store takes again under a new id, as it does one an undo puts back, is still the block the proposal named.

**A removed card can be put back for as long as the editor is mounted.** A control at the foot of the cards names the card removed last and restores it, then the one before it, where the undo toast was the only way back and lapsed after six seconds. ⌘/Ctrl+Z off a text control restores it too until the next edit lands, a review answer given and taken back since being no edit. A restored card returns beside the card it stood under, so a card added, moved or removed since no longer withdraws the offer; one whose `$id` a card added since now holds is minted another. `VisualStrings` gains `undoRestore`.

**A short description stands under its label, and a description's markdown is drawn.** A field description of up to 72 characters is set in flow under the field's label, where it sat behind an info marker that showed only on the field's hover or focus; a longer one keeps the marker and its popover, as does a table column's. A description's inline markdown draws as marks in both places, a link as its words, where backticks and asterisks printed literally, and the text that describes the control to assistive tech is the words alone.

**A field says that it shows its default, and offers the way back to it.** A card's text, number, enum, boolean or date field that is unset over a `default:` that prints carries a `Default` tag at the end of its label row, which also describes its control. Written over such a default, it carries a `Reset` button in the same place, shown on the field's hover or focus and named for the field, which unsets it and puts the focus on its control, where a text field emptied over its default had no way back to it. An undo in a text field back to the default it held unwritten unsets the field again, where it left the default written. `VisualStrings` gains `fieldDefault` and `fieldReset`.

**Escape, then Tab or Shift-Tab, leaves a body in either direction.** Escape in a body keeps the focus and the caret where they are and hands the next Tab or Shift-Tab to the browser, from a list item too, where it blurred the body: the focus was then drawn nowhere and Shift-Tab landed back in the body. Any other key, a press or an edit gives Tab back to the body. A Tab the body holds to no effect shows `Esc, then Tab, to move on` in the leaf's corner, and Escape shows `Tab to move on`, both in a status region. `VisualStrings` gains `leaveTaught` and `leaveArmed`, and `shortcutLeave` reads `Let Tab leave the editor`.

**A card moved by its button keeps the focus on that button.** A move from the keyboard leaves the focus on the button pressed, at the stack's edge too, where it fell to the page whenever the move re-inserted the card or disabled the button. A move button at its edge is inert by `aria-disabled` and out of the tab order.

**The focus ring is two pixels, and more contrast steps the field edge.** The ring every control draws on focus is 2px wide, where its 1.5px rounded down to one device pixel on a 1× display. Under `prefers-contrast: more` a field's edge stands at 3:1 against the card and the ring at 3px.

**A switch draws in forced colours.** Under Windows High Contrast and other forced palettes a switch draws its track in the system's button stroke and its thumb in the system's text or highlight colour, where it drew nothing.

**An unset optional switch says None.** A `boolean?` with no answer writes `None` beside its centred thumb, the word every other unset optional control shows.

**A card's name is a size up, and its controls name it.** The card title stands two steps up the type ramp, so a card reads above the sections inside it. Move up, Move down and Delete carry the card's title in their accessible names (`Delete card, Findings`), and the move buttons draw arrows, where they drew the chevrons a section's disclosure draws.

**A list's standing row says what typing there does.** The row an empty list of text, prose or numbers draws to type into ghosts `Add an item…` (`arrayStanding`), where it was a muted empty box. A row's remove draws a cross, where it drew a minus.

**The slash menu announces its highlighted row.** As the arrows move through the menu a polite live region speaks the row and its place (`Table, 6 of 6`, `slashPosition`), the caret never leaving the text.

**The preview is a named region with named pages.** The pane is `role="region"` named `Document preview` and each page `role="img"` named `Page 1 of 3`, where the pane was an unnamed tab stop over canvases with no text. A role or name the host gave the container stands. The two strings are `previewLabel` and `pageLabel`.

**Wording.** `Add card` is sentence case, a matrix counts `2 of 7 selected`, a held prose leaf says `This field has formatting it can't edit here. It is kept as it is.`, a date error says to check the day and month rather than to type `YYYY-MM-DD` under segments that read otherwise, and a record's drag handle names the `Alt+↑/↓` chord that moves it too.

**The format bar has a key.** Alt+F10 over a selection raises the format bar at once and puts the focus on its first control, where a keyboard had chords for the marks and lists and no route to the font picker. Worked from there the bar keeps the focus through an action, Tab and Shift+Tab walk its controls and wrap, the arrows step between its buttons, and Escape returns the focus to the selection with the bar still up. Entered by a press, the bar is unchanged. `editorShortcuts` lists the key, and `ShortcutStrings` gains `shortcutFormatBar`.

**Two marks over one range commit.** A second mark set over exactly the range of another, bold then italic over one selection, is written to the document, where the commit was refused (`commit-lost`), the document kept the first mark alone, and every later edit to that field was refused with it until the two ranges differed. The projection now orders marks as the store keeps them, by range and then by kind.

**Review draws in the editor.** `<VisualEditor review={items}>` takes a list of what someone other than the reader proposes, and draws each item in the editor's own flow, by blocks of a rich text field or a body or by a field's path. A proposal reads its paragraphs as rewritten to its Markdown, the words that would go struck and the words that would come tinted, with blocks it adds set in flow and **Accept** and **Dismiss** at its end; a field's proposal stands under its control the same way, a list by the members it drops and adds and a record by the keys it changes, the records of a list it keeps left out. A paragraph takes one proposal that rewrites it and one that adds after it. A proposal draws the formatting it changes on words it keeps, as it draws the words it changes. What the reader writes in a paragraph under a proposal is kept, unstruck; where the reader has rewritten past the proposal's own words, the proposal is marked **Edited since** and gives the whole paragraph as it now reads to the whole proposed one. A proposal that would write nothing draws nothing. Accepting is the editor's own edit: what lands is what was drawn, `onChange` reports it and undo takes it back. An accepted proposal the host still lists is drawn as the change it made, a line under its words, a wedge where words were only removed, or a line along the foot of a field's control, and the pointer or the caret resting on it raises a card with what it replaced and **Undo**, which takes it back out of order and reports `reopen`; `answerReview(…, 'reopen')` does the same for many, and `onReviewDrawn` names the accepted ones in `accepted`. `onReview` reports each answer, `accept` or `dismiss`, and `reopen` when **Undo** or ⌘Z takes one back: ⌘/Ctrl+Z from anywhere in the editor undoes the answers since the reader's last edit, newest first, a batch at once, restoring what an accept wrote. `onReviewFocus` reports the item under attention, and ⌘/Ctrl+Enter and ⌘/Ctrl+. (`REVIEW_KEYS`) answer from the keyboard, ⌘/Ctrl+Enter accepting a proposal over a task item's tick, which `shortcutTask` now says. `onReviewDrawn` reports the open items drawn in document order, the proposals the reader has written past, and why each listed item that is not drawn is not. `answerReview(ids | 'all', action)` answers items as their buttons would, and `stepReview(1 | -1)` walks the drawn items, as ⌘/Ctrl+⌥/Alt+↓ and ↑ do from anywhere in the editor; an answer by chord goes on to the next item unless `reviewAdvance={false}`. `REVIEW_KEYS` is exported from `@quillmark/svelte/visual`. `revealReview(id)` brings an item to the reader, opening the group that holds it, and with `{ focus: true }` puts the caret in it; a closed group's header marks that it holds one. Typing beside a batch of open proposals diffs only the paragraph typed in, and attention moving from one item to another diffs nothing and redraws only the leaves that hold either. The words are `strings` keys and the hue is the new `--qm-review` dial. Under forced colours a proposed word is underlined, an added block outlined and each answer a bordered button.

**A drop anywhere in a table cell lands in that cell.** Text dropped on a cell's padding, or on the edge of its text where no line is, lands in the cell at the nearest place in its text, where the first landed as a new paragraph above the table and the second was taken and dropped.

**Enter in a list of numbers moves on.** Enter in a number row that holds a number commits it and takes the focus to the next row with its number selected, or from the last row to a standing row for the next number, where the caret stayed and the next digits ran onto the number just entered.

**The format bar over a table cell stands below the cell's row.** A selection in a table cell raises the format bar under the row it is in, where it stood above the selection and covered the row above, header cells included, until it closed.

**Dragging a whole word out of a line leaves one space.** A text drag that moves whole words from one field to another closes the gap they leave to a single space, or none at a line's start or end and before closing punctuation, where the two spaces around the words stayed.

**Undo takes back a change to a list's rows.** ⌘/Ctrl+Z anywhere in an array takes back its latest insert, remove, split, join, paste over several rows or move, the focus and caret returning to where they were, and ⌘/Ctrl+Shift+Z or Ctrl+Y puts it forward again, where each did nothing. A step is taken while the rows stand as it left them, so an edit typed in a row since undoes first, a record's cell undone back to empty standing as the step left it, and a nested list answers for its own rows. A split's or a paste's own row keeps no step of its own for it.

**Typing in a table cell undoes as a run.** A run of keystrokes in one cell of a table island is one undo step, as typing in a paragraph is, where each keystroke was a step of its own; a keystroke in another cell, or any other change to the table, opens the next.

**A date left half typed shows what it stores.** Digits typed into a date or `datetime` storing nothing, short of a whole value, are put back as the focus leaves, where they stayed on screen with nothing written; a `datetime` given its date and no time is one.

**Typing in a by-value cell costs its card, not the document.** A run of commits to one field, which is typing in an array element, a subform cell or a table cell, rebuilds only the card it is in past its first commit, and the whole-document derive, `quill.validate` with it, lands 300 ms after the run's last commit. A validation diagnostic therefore follows a pause in the typing; a refused commit still draws at once. A host that writes the document itself calls `refresh()` as before.

**An array of numbers, enums, booleans or dates draws its type's control per element.** Each row is the number input, listbox, switch or date control its `items` type maps to, where it was a text input that offered an enum no members and wrote a number as text. `+ Add` adds the blank for an enum or a date and `false` for a boolean. A number has no empty answer, so `+ Add` opens a standing row after the last element that writes nothing until it holds a number, and emptying a number row removes its element, offered back on the undo toast. The remove of a scalar row is a tab stop, Enter and Backspace being its control's.

**A table's grip drag follows a scroll.** A row or column held by its grip picks its drop again when anything scrolls under the pointer, where the drop rule stayed at the place measured when the drag began, and held near an edge it scrolls toward the lines out of view, the page for rows and the table's own scroller for columns, as a record list's handle does.

**A matrix's added item is offered back when removed, and its add box keeps what was typed.** The remove of an added item offers it on the undo toast, columns and all, as an array row's does. Words typed in the add box are added when the focus leaves it, the focus staying where it went, where a click elsewhere discarded them; Escape still clears the box unadded.

**Alt+↑/↓ moves a table's row and a line of a list.** The chord that moves a record's row moves a row of a `layout: table` array and an element of a list of lines or scalars, from any cell of the row or from its remove, the focus riding with the row; neither draws a handle. A control that takes the chord itself, a listbox or a date segment, keeps it.

**Delete or Backspace returns an answered `boolean?` to unset.** With the focus on an optional switch that holds an answer, either key removes it and the switch draws its third state again; no control is drawn for it, and a press still only answers.

**A collapsed record shows what it holds.** A closed row of an array of objects draws the words of its first one-line text cell after `Item N`, at the label ink, so closed rows are told apart without opening them. The row's title and its accessible name are unchanged.

**A record row released outside its list stays where it was.** A handle drag whose pointer is more than a row's height past either end of the list draws no drop rule and moves nothing on release, where it landed the row at the nearest end however far away the release was.

**A table line released outside its table stays where it was.** A grip drag whose pointer is more than a line's extent past either end of the table draws no drop rule and moves nothing on release, where it landed on the nearest line however far out; and over the lifted line itself, where a release moves nothing, no rule draws either.

**Text dragged from one field to another moves.** A drag from one prose leaf into another, a table cell among them, deletes the dragged text from the leaf it left once the other has taken the drop, where it was left in both. Holding the copy modifier (Option on Apple platforms, Ctrl elsewhere) copies, as it does inside one field. Undo in either leaf takes the whole move back and redo puts it forward again, the two leaves keeping separate histories.

**A text drag between a table cell and its own field undoes as one step.** A word dragged out of a table cell into the prose around its table, or into the cell from that prose, is two edits to one field; one ⌘/Ctrl+Z takes both back, where the first left the word in both places and it took a second to finish.

**A `datetime` field edits its time.** The date control draws hour and minute segments after the date's for a `datetime` and writes `YYYY-MM-DDThh:mm`, keeping the seconds of a stored value that carries them. It wrote `YYYY-MM-DD`, which the writer refuses for the type, and hid a stored time.

**Several lines pasted or dropped into a line split it where they land.** In a list of lines, the text after the caret or the drop point goes on with the last line, as a textarea's split leaves it, where it stayed behind the first; the caret ends between the two.

**Enter splits a line of a list, and Backspace and Delete join two.** In a list of lines, `text` or `richtext`, Enter short of a line's end moves the rest of the line, marks and all, to a new row below with the caret at its start, where it opened an empty row and left the rest behind; at the end Enter still opens an empty row. Backspace at a line's start joins it onto the line above, and Delete at a line's end joins the next one onto it, the caret between the two, where both did nothing. A join that would pass the items' `max:` does nothing.

## v0.33.0 - 2026-11-09

**An applied prose commit leaves new block ids to the store.** A commit that lands as a change sends each block the store does not hold as a placeholder, and each block node then takes the id the store holds, outside history. The id a node carries for a new block before its commit is provisional, so a host reads block ids from the store.

## v0.32.0 - 2026-11-08

**An anchor draws as a span a host can find.** Each ranged anchor a prose leaf holds draws its text inside a span carrying `data-qm-anchor`, the anchor's id, with no style of its own, so a host styles an anchor by attribute and measures it for a popover. An anchor the host places in the document (`doc.apply` with an `anchor` step, or `reattach`) draws once `applyExternal` re-reads the leaf. A point anchor draws nothing.

**The editor's shortcuts are exported.** `editorShortcuts(strings?)` from `@quillmark/svelte/visual` returns the prose leaf's shortcuts as `{ keys, label, scope }` entries, `keys` in `prosemirror-keymap` notation and `scope` one of `field`, `body`, `list` and `table`, read off the tables the keymaps bind from, so a host's shortcut list follows a rebinding. `VisualStrings` gains a `shortcut*` key per label.

## v0.31.0 - 2026-11-06

**On `@quillmark/wasm` 0.135.** The peer range is `>=0.135.0-0`. `Delta`, the text change `applyExternal` and `onCaretMove` map through, is declared by `@quillmark/svelte/core`, since the core no longer exports one. A `text` leaf commits its field as the engine's plain codec spells it: Enter opens a paragraph, stored as a blank line, and Shift-Enter opens a line, stored as `\n`; its paragraphs draw at a richtext leaf's block rhythm, and a trailing newline draws as the empty line it opens. A copy out of it writes a paragraph break as a blank line, and a paste reads one back. A matrix's added item reads its `title` off the plain content it rests as. A card add or retype places the card through `doc.unchecked.insertCard`.

**An `object` array row is named by its number.** A row's summary reads `Item` and its 1-based number (`Item 2`) whatever the record holds, open or collapsed, and its accessible name is the label with that title (`Signers, item 2`). It read the first one-line text cell, which named a row by whichever cell the schema declared first and fell back to the label and number when that cell was empty. `VisualStrings` gains `elementItem` for the title; `elementUntitled` is the accessible name.

**An open `object` array row's summary is a line.** Open, the summary drops its box and stands at the tap rung over the subform, its title, chevron and remove where they stood collapsed.

**A list of one record draws it open.** An `object` array in list layout holding one element shows that element open on mount and whenever a remove leaves one; a press on its summary still closes it.

**An empty list of lines draws a row to type into.** An array whose elements are not `object`s, holding none, draws one standing row, a row's own box ghosted at the muted rung and empty, so its first line takes no press of `+ Add`. The row is no element: Enter and Backspace in it do nothing and nothing is written until it holds something, so the field stays absent or `[]`. Its first edit commits it as the first element, and the caret stays where it is.

**A removal can be undone.** Deleting a card, or removing an array row by its remove or its key, raises a toast at the foot of the surface whose Undo puts it back where it was, holding what it held; ⌘Z/Ctrl+Z takes it too, from the page, from a control that keeps no history, or from the control the removal handed the focus to until it is edited. The offer lapses after six seconds, held while the toast is under the pointer or the focus, and another card operation, or any other change to a list's rows, withdraws it. While an offer stands, a ⌘Z at the page's body is the editor's, so a host's own body-level ⌘Z does not hear that press. `VisualStrings` gains `undoRemoved` and `undoAction`.

**Panels open independently.** A card's panels open and close each on its own, the first open on mount; opening one no longer closes another, and a header press scrolls nothing.

**A diagnostic draws under its own control and marks it.** In a record, a property's diagnostic stands under that property's control rather than in the label row, and every control holding a diagnostic draws a danger ring, carries `aria-invalid`, and names the message as its `aria-errormessage` and in its `aria-describedby`. A closed panel's header draws a danger mark while a field inside it holds a diagnostic (`strings.groupFlagged`). A `type_mismatch` and a `format_violation` read in plain words by default (`strings.diagTypeMismatch`, `diagFormatViolation`); `formatDiagnostic` still takes precedence. A date holding text that is no date shows that text beside the field.

**Wells take an edge, and live controls rest visible.** A control's well draws a hairline inside its edge, and a record row's summary is a line, open or closed, its chevron the only change. A row's remove and a matrix member's remove rest at three quarters opacity rather than appearing only under the pointer, and the `+ Add` chip and a matrix's add box rest at full label ink. Under forced colours wells, chips and the add affordances draw system-colour borders. The popover surface is near-opaque.

**The enum list is its members.** The list draws each member with a checkmark on the current one and a `Default` tag on the default; the unset sentinel row is gone. A written field ends the list with `Reset to default` (or `Clear` where nothing prints), which unsets it. `VisualStrings` drops `enumUnsetTagNone` and gains `enumReset` and `enumClear`.

**A run's last field takes the row where it would stand alone.** At two tracks the last of an odd run of compact fields spans the row, and at four the last of a run one past a multiple of four does; elsewhere it shares the row.

**Row removes leave the tab order.** A line's and a record's remove button is no longer a tab stop; Backspace on an emptied line removes it as before, and ⌘/Ctrl+Backspace on a record's summary removes the record. A table row's remove stays a stop.

**Smaller controls read better.** A card title draws at the paper rung; the last add-card strip is a pill; a field's hint glyph appears on hover or focus, and rests visible on touch screens; the switch is larger; a matrix checkbox is an outline until ticked; card controls rest visible on touch screens. The slash menu names each command (`Bulleted list`) with its token beside it, and `SlashStrings` gains `slashName`.

**A comment anchor survives delete and undo.** An anchor whose text a deletion swallowed came back without its anchor on undo, since anchors live beside ProseMirror's history rather than in it. The leaf now holds the anchor as a ghost of the deletion and puts it back at its range when an undo restores the deleted slice whole.

## v0.30.0 - 2026-11-02

**On the content model of `@quillmark/wasm` 0.134.1.** The peer range is `>=0.134.1-0 <0.135.0-0`. A prose leaf lowers each edit to a `Change` through the store's `diff` and commits it with `apply`, naming its card by `$id`; a field not yet at content rest, or an `apply` that throws, takes `replace`. Content offsets are UTF-16 code units, so `Place.pos`, `onCaretMove` and the `Delta` `applyExternal` takes count UTF-16 where they counted scalar values. A table's cells are its island's slots, and a merge keeps its span. A retype removes the card, then inserts it, since card ids are unique.

## v0.29.3 - 2026-11-02

**The `@quillmark/wasm` peer range stops below 0.134.0.** 0.134 removes `applyChange`, `overwrite` and `mapPos`, which the prose codec calls, so a range admitting it installed a wasm the editor throws on at its first edit.

**`Preview` exposes `washField(field)`.** It plays the editor's arrival wash over every box the compile places at the address and moves nothing: no scroll, and the follow stands. It answers `false` where the compile places nothing. A host marks a change it wrote into the document in both panes, calling it after the `refresh` that carries the edit.

**A rich-text caret stays clear of a pane's `scroll-padding`.** A prose leaf's reveal keeps the caret its line of clearance past the block-axis `scroll-padding` its scrollports declare, so a host that covers the bottom of a `.qm-pane` with an overlay sets `scroll-padding-block-end` on it and typing stays above the overlay. The reveal ignored scroll padding, letting the caret slip under the overlay.

**A trackpad pans a zoomed preview diagonally.** Over pages that overflow both ways, a scroll carrying both axes moves the pane along both; macOS railed any scroll that leaned more than two to one on an axis to that axis alone.

## v0.29.2 - 2026-10-30

**`VisualEditor` exposes `washField(field)`.** It plays the arrival wash over a mounted field and moves nothing: no focus, no reveal, no scroll. A field in a closed group washes nothing, and a nested address washes its field's box. A host marks a change it wrote into the document with it, leaving the user's caret where it was.

## v0.29.1 - 2026-10-30

**A card's column is mirrored.** A field's well ends where the body's lines and the delete glyph end, the same distance inside the card's inline inset as it starts; wells ran 5.5px further toward the end edge than anything else in the card.

**The add strip between two cards draws no plus.** It rests invisible and fills its pill on hover or focus, its accessible name still `strings.addCard`. The strip past the last card reads `+ Add Card`, the strip drawing the `+` before `strings.addCard`, which defaults to `Add Card`.

## v0.29.0 - 2026-10-30

**The editor takes changes a host made to the document.** `VisualEditor` exposes `applyExternal(field, delta?)`, `refresh()` and `applyCardOps(ops)`: a live session writes another client's edits into the `Document` and says what moved, and the surface re-reads without reporting it through `onChange`. A prose leaf re-hydrates as one step outside its undo history, so undo takes back only the leaf's own edits, and `delta` carries the caret through the change; card ops move the card keys, so a card that stays keeps its leaves. `createField`'s `applyExternal` takes the same `delta`, and lands as one step wherever the hold stands, where it rebuilt the leaf's state and its history with it.

**A structure op's `EditorChange` carries its `op`**, a `CardOp` for an add, a move or a removal, by index.

## v0.28.0 - 2026-10-29

**A list is tight inside and stands off its neighbours as one block.** Items, an item's unnumbered lines, a task item's body and a sub-list sit flush, told apart by marker and indent; the paragraph gap falls only before and after the list. Each of them stood off the next by the paragraph gap.

**Enter on an empty middle item leaves the list** as a paragraph at full width, the list splitting there and the items below counting from 1; an empty nested middle item lifts one level. It took the marker off and kept the line as a continuation of the item above, and a second Enter put the marker back on, so Enter never left a list from its middle.

**`.qm-frame` draws no sides or corners under the split's threshold**, where one track is the whole width: it keeps its top and bottom rules. On a phone the frame drew a vertical line down each side of the screen.

**Text sets a font family from the host's library.** `VisualEditor` takes `fonts`, the faces `engine.fontFaces(quill)` lists over an engine built with the host's `fonts`, and the format popover offers each family in a picker, its default setting none. `fontLabels` names what the picker shows for a family, which otherwise shows as itself. The editor registers those faces with the page while mounted, so a run draws in the face the preview sets it in. A field holding a `font_family` mark, a table cell's included, edits and keeps it, and the picker offers a family the document sets though the library lacks it, so it can be cleared; with no library and no family under the selection the picker draws nothing. A pasted span styling `font-family` sets no family.

**Select-all raises the selection popover**, in a leaf and in a table cell, once it stands still as any keyboard selection does. Mod-A selected the whole leaf and raised nothing.

**A table draws and edits merged cells.** A cell's `colspan` and `rowspan` draw as the span they say, and a sweep of several cells offers Merge, which joins their texts a line each, while a merged cell offers Split. Row and column ops keep a span whose lines stay together, a copy carries the spans, and the caret walks a merged cell as one stop. The grips and column borders hang off rails of no size before the first row and column, where they hung off the first row's and column's cells.

**`@quillmark/wasm` 0.133.0 is the floor.** A table's header rows are its `head`: the header toggle writes `head` 0 or 1 where it wrote `headless`, and a table whose `head` is past 1 draws that many rows as its header. A field holding a `qm-<name>` element or a definition list is edited, where it was held read-only: the element imports as what it wraps and the list as one paragraph.

**The matrix add box rests at the add chip's rung**, idle under a pointer and muted on a touch screen, and comes up under the pointer, the focus or typed words, where it rested at full label ink beside a chip that rested faded. The chip eases up as the box does, where it snapped.

**Cards draw no border, and the ground is the field well's tone.** A card is told from the ground by its tone alone, in every mount; the un-schemable card keeps its dashed edge, now the only edge a card draws. At the light pole the ground behind the cards, the preview's desk and the preset's `--qmh-page` deepen from `#f8f8f8` to `#f2f2f2`; at the dark pole they were the well's tone already. The body of a 400px pane gains 2px.

**Under `.qm-pane` the editor's gutter is 16px**, where it was 20px, the width of the seam between cards, so the ground is one width all round the stack. With the borders gone, a 400px pane writes a 338px memo body where it wrote 328px. A page-mounted editor keeps its 20px.

**The preset's host scale defaults to the surfaces' own poles**, `#fff`/`#1c1c1c` and `#272729`/`#d7dadc`, where it fell back to `Canvas`/`CanvasText`. At the dark pole a page that turns no dial meets the editor's ground and the preview's desk at one tone, where it sat near-black around them; at the light pole host ink is `#1c1c1c` where it was black. `--qmh-ink-meta` takes the surfaces' label figure (35%) and `--qmh-border-strong` steps half way to the ink, so each still clears its contrast floor against the new poles. `--qmh-scrim` is the backdrop a host's modal lays over the page.

**A hover steps off whatever plane it lands on**: `--_qm-surface-hover` is the ink at 8% laid translucent, where it was one tone off the card. At the dark pole a button in the selection popover and an option in a table's alignment cluster drew no hover, the fixed tone sitting level with the raised plane under them.

**A card's text stands on one column at both ends.** The body's lines and the un-schemable card's note start where the title and the field labels do, where the body stood 2.5px further in and the note 5.5px further out, and the body gains 5px of measure. The tips slip starts on that column too and ends where a card's delete glyph does, where it stood a further 10.5px in, and takes the card's own corners, so the pair has the silhouette every card has. The un-schemable card's type picker draws its value in the surface's ink rather than the browser's.

**Floating surfaces share one inset and one radius.** The enum listbox, the card stack's kind menu and the slash menu hold their items 4px in from the surface's edge, where they held them 2px in, so a highlighted item's corners run concentric with the surface's. The table's alignment cluster takes the format popover's geometry, the card's radius and a 4px inset, and stands 34px tall where it stood 26px. The format popover's link prompt stands its buttons at the input's height, so switching to it no longer gives the row two heights.

**`Mod-Enter` ticks a task item's checkbox from the keyboard**: ⌘Enter or Ctrl+Enter flips the nearest task item around the caret as one step `Mod-z` takes back, where only a pointer could tick one. Outside a task item, and inside a fence, the key keeps leaving a code block.

**A switch's thumb shows which way it stands at either pole.** Unchecked, the thumb draws at the label rung over its track, where it drew in the card's own tone at about 1.2:1 against the track; checked, it keeps the card's tone over the accent. The track is sized off the thumb, so the checked thumb sits one inset from the end cap at any `--qm-space`, where a larger dial ran it into the cap.

**Chrome inside a field's box takes the label rung.** The enum's chevron and a date's separators draw at `--_qm-ink-label`, where they drew at the value's ink, so the slashes of an empty date no longer stand darker than its `mm`/`dd`/`yyyy`.

**A date's digits start on the column every other box's text starts on**, where they stood 2px further in, and the Today chip's label ends on the same column from the right, where it stood 20px in. Number inputs and date segments set tabular figures. The guidance surface stands one `--qm-space` step off its glyph's target, as the enum list and the add-card menu stand off theirs, where it stood 6px off.

**An open matrix's add box stands in the roster's columns**: its plus where a tick stands and its words where a title starts, where both sat 8px further in, and a press on the plus lands in the box. An added item's remove is the minus an array row's is, where it was a cross, and rests at the muted rung on a touch screen as an array row's does.

**A matrix's tick is a fill, as a switch's track is**: unheld, it draws the switch's unchecked tone with no edge, where it drew the field well under a hairline that matched it at the light pole.

**A table's pinned remove hides the column scrolling under it all the way to the clip**, where a sliver of that column showed past the slab's rounded corners.

**Every hairline is one stroke, one and a half ground steps off the card at both poles**: the rules closing a card's payload, the verticals, the dashed edge of an un-schemable card, a table's grid and a floating surface's edge all take it, where a light stroke sat barely off the card and a dark one twice as far, and a table's grid took a rung of its own.

**The band is a resting fill one ground step past the hover step at both poles, and the off switch's track and the unticked box rest on it**, where the three sat within a step of each other and both marks took the hover rung, so an off switch read as a button under the pointer. The thumb clears 3:1 on it at 4.6:1 in light and 3.3:1 in dark.

**A matrix tick and a prose task box take the inner corner**, where each halved it to a corner on no rung.

**The table's alignment cluster is the format popover's material**: translucent over a blur, and it scales in, where it drew an opaque plate that appeared at once.

**An open `object` row's subform hangs at the row's edge**, where it stood a nesting rung in, so a step in is one distance whether it is an open row, an object in an object, a variant's cells or a matrix's columns; the cells a variant unfolds stand one rung under the discriminant, as a row's and a member's do, where they stood two.

**A card's delete rests at the label ink**, as an array row's and a matrix member's remove do, and takes their danger tint and colour under the pointer or the focus, where it rested at a faded danger and kept the neutral hover fill.

**A typed card title draws at the ink**, steady under the pointer and the focus, where it rested at the label ink and stepped up on hover; the automatic title stays at the label ink, as every placeholder does.

**A section's guidance marker stands beside its name**, where it stood at the far end of the header row; the whole row still opens and closes the section.

**A disclosure chevron strokes at the weight of every other glyph**: the 16px chevron of a section and of an `object` row draws the 14px chip glyph's stroke, where it drew a seventh heavier.

**A Today toggle the default supplies drops its hairline**: it keeps the pressed fill, and the default ink alone says it is shown and not written.

**A table that scrolls fades its cells in before the pinned remove** while more of it stands past the end edge, where the remove cut the last visible column at its edge.

**Strikethrough and code take keys**: `Mod-Shift-x` toggles `strike` and `Mod-e` toggles `code` in a prose leaf and a table cell, and the popover's tooltips name both chords.

**The preset's `.qm-app-footer` stands on the head's plate**, `--qmh-surface`, where it showed the page tone beneath it, so the two bands framing an app's panes match.

**A list in a prose leaf indents by two digits and the nesting step**, where it indented 16px, so a tenth item's number stands inside the leaf as the first's does.

**An open matrix member takes a rung of air from the members around it**, as an open array row does, so its columns stand nearer its own tick than the next member's.

## v0.27.0 - 2026-10-26

**Zooming the preview stops at the pane-width fit as it stops at 100%, and landing there is the default again**: Ctrl/⌘-wheel and pinch hold at it, `Mod +`/`−` step to it, and from there the page follows a dragged divider and the zoom pill goes, where zooming back past the fit left the page at a fixed size the divider no longer moved.

**A pinch or wheel leaving a zoom it held moves on from it smoothly**, where the page jumped by the stretch the hold had absorbed.

**Dragging the divider beside the preview re-rasters its pages once the drag rests**, where every mounted page re-rastered on every frame of the drag.

**The preview's zoom pill stays on a touch screen while the zoom is not the fit**, where it faded and no touch brought it back.

**A card's box names its kind.** `data-qm-card` carries the card's kind, `main` for the main card, where it was a bare marker, and THEMING.md promises it as the one schema-named hook a stylesheet may aim at: `[data-qm-card='indorsement']` lands on every indorsement the editor draws. `[data-qm-card]` still matches every card. No hook names a field or a property, and `data-qm-prop` stays the surface's own.

**The preset's shell computes at specificity zero.** `.qm-workspace`, `.qm-bar`, `.qm-split`, `.qm-switch` and `.qm-frame` are drawn inside `:where()`, so a host's rule on the same element wins in any sheet order, where one of equal specificity lost to a preset sheet landing after it. A `.qm-control` in the switch band still centres.

**The preset draws an app's chrome.** `.qm-app-header` is the band naming an app, `.qm-app-title` its name, `.qm-app-footer` the line signing it and `.qm-app-primary` the one action it leads to, wearing `--qm-accent` at the touch floor. All four compute at specificity zero.

## v0.26.2 - 2026-10-24

**A host that drops its `doc` and `quill` together unmounts the editor cleanly**, where a document with a subform prose cell (an `object` field's `text` or `richtext` property) threw `Cannot read properties of null (reading 'schema')` from the cell's teardown and left the host's page half-rendered.

## v0.26.1 - 2026-10-24

**A two-finger touch gesture on the preview pans as well as zooms**, the pages following the fingers' midpoint, where a pinch held the point between the fingers still and a two-finger drag moved nothing.

**`Mod +`/`−`/`0` zoom the preview only while it holds the focus**, where they also zoomed it with the pointer merely over it and took the browser's own zoom keys from a writer typing in the editor.

## v0.26.0 - 2026-10-23

**Numbering or bulleting a selection inside a list of the other kind splits that list** (`Mod-Shift-7`, `Mod-Shift-8`, the toolbar buttons), as Google Docs and Notion do, where it retyped the whole list. The selected items become a list of the kind, joining one of that kind they touch, and the items after them count from 1.

**A list copied out of desktop Word or Outlook pastes as a list**, nested by level, where each item landed as a paragraph reading `1.      Alpha`. `1.`, `a.`, `(1)` and `(a)` markers number their level, and Word's bullet glyphs bullet it.

## v0.25.0 - 2026-10-23

**`Mod-Shift-7` and `Mod-Shift-8` number or bullet every line of the selection, and the selection toolbar has a button for each** (#818). A run of paragraphs becomes one list, one item a line, a list of the other kind is retyped whole, and the new items join a list of their kind they touch. An unnumbered line under an item becomes the first item of a sub-list of the kind under it, the item keeping its number. Where every selected line already carries the kind, the markers come off instead: the items lift out to full-width paragraphs and the items after them count from 1, and in a sub-list they stay as unnumbered lines under the parent item. A fence is left where it stands. The new strings are `formatNumberedList` and `formatBulletedList`.

**Two lists of one kind that an edit leaves touching are one list** (#816), so the items below count on where they restarted at 1. Taking the line between two lists by Backspace, Delete or a selection's delete joins them, and so does numbering the line above or below a list, by shorthand or `/` pick, whatever `N. ` is typed: `N` is where a list counts from only where it touches no list of its kind. Two lists that arrive touching from markdown stay two.

**List items and their unnumbered lines are spaced as paragraphs are**, where a run of items was drawn tight and a line under an item had a gap above it and none below, so it read as the start of the next item. A sub-list stands off its item's text by the same gap.

**Tab stays in a body.** On a block standing right after a list, Tab moves it into the list's last item, after what that item holds, so a paragraph lands as the item's unnumbered line; elsewhere Tab and Shift-Tab do nothing, where they left the editor and carried the next keystrokes into whatever control took the focus. Escape gives the focus up, so Escape then Tab is the way out. A one-line or `text` field keeps Tab as field navigation.

**`_em_`, `__strong__` and `1) ` are shorthands**, as `*em*`, `**strong**` and `1. ` are. An underscore pair opens only past a word, so `snake_case_name` stays text.

**A typed URL links on the space after it**, a bare `www.` read as `https://`, as a URL pasted over a selection links it. Backspace on the press after takes the link back.

**An edit that moves a block is an undo step of its own**, an Enter, a join, a wrap or a lift, with the typing after it, where a burst of typing around one undid as one step.

**A date cleared segment by segment writes its blank as the last segment empties**, so the preview follows the clear at once, where it wrote nothing until the caret left the field. A segment emptied while others stand still holds until the caret leaves.

**An item's number is its position, and no keystroke writes one.** Backspace at the head of a later item takes its marker off and keeps its text as an unnumbered line under the item above, where it lifted the item out and split the list, stamping a `start` on the items after it; a nested first item's text joins the item it is nested in. The items below close up, so Enter then Backspace in the middle of a list is the list it was, where it left `1, 3, 4`. An empty item is spent, the caret at the end of what stands above it. Backspace on a top-level first item still lifts it out, and the next item counts from the list's `start`, where it kept its old number.

**Leaving a list is Backspace's, one rung a press, and Shift-Tab stops at the top level.** Backspace at the head of an unnumbered line under a top-level item takes it out of the list as a full-width paragraph, with the item's lines after it, where it joined the line onto the one above; the list splits there and the items after it count from 1. The press after is the join. A line with a sub-list below it in its item, and a line in a nested item, keep the join. Shift-Tab on a top-level item, or on a line under one, does nothing, where it lifted the whole item out of the list and restarted the items after it at 1.

**Enter on an empty middle item keeps an unnumbered line under the item above**, where it split the list and restarted the tail at 1; Enter on an empty unnumbered line gives it a marker back as the next item, or leaves the list below the last one.

**Delete at the end of an item joins the next item's line onto it**, its nested list staying under the joined line, where it lifted the next item out of the list. Delete at the end of the line above a list joins the first item's line onto it.

**Tab on a list's first item does nothing**, where the focus left the editor.

**`- ` and `N. ` at the head of an item are the item's**, where both stayed text. On a list's first item they retype the whole list, `1. ` numbering bullets and `- ` bulleting numbers, and `N. ` sets where the list counts from, back to 1 included. On a later item the other kind opens a sub-list under the item above, as Tab does, so `- ` in a new numbered paragraph starts its lettered subparagraphs. The `/` menu offers the other kind in an item's first block, and `subparagraph` there opens the sub-list.

**Enter at the head of a list's first item opens a new empty first item** (#820), where a list that opened the body, or stood under a rule or an island, took a plain paragraph above it. Enter on that empty item lifts it out to the paragraph above the list, so a title is still two presses away.

**A marker the item already shows is taken as typed** (#821). `2. ` typed at the head of the second item of a numbered list, any `N. ` on a later item, `- ` on a bulleted item, and `a. `, `(1) ` or `(a) ` at the head of a nested item are consumed and change nothing, where they stayed text and the item read `2. 2. Second`. Backspace on the press after gives the text back.

**Tab on an unnumbered line sinks that line alone** (#822), the first item of a sub-list under the item, where it sank the whole item, numbered line included. **Enter at the head of an unnumbered line holding text opens an empty unnumbered line above it**, where it turned the line's text into the next item.

**`subparagraph` is offered only where it nests a line under an item** (#826), where outside every item it opened a top-level bullet list.

**A pasted list takes the numbering of where it lands** (#807). A list pasted on an empty item joins that list as its next items, in its kind, where it nested under the empty item, and a list pasted on the empty line under a list of its kind joins it. A list pasted on a line of its own keeps the `start` it was copied with; a copy starting past an ordered list's first item counts from 1, where it kept the list's `start`.

**Text copied from inside one line pastes as text**, so a word taken out of a numbered paragraph and pasted at the head of another line joins that line, where the line became an empty item holding a nested list, or a plain paragraph became a one-item list (#813). A heading's or a fence's text no longer retypes the line it lands at the head of either. An item copied off a web page still lands as an item.

**Items pasted into an item's line are its list's**, so a whole item cut with its line end and pasted at the head of another lands above it in the same list, where it nested a list under an empty item (#815).

**Alt+↑/↓ in a list moves the item** past the one beside it, its sub-items with it, and a selection across items moves them together, the binding array rows and table lines move on. At the list's edge the key does nothing (#815).

**Paragraphs pasted into an item's first line are items**, each numbered as a word processor numbers them, where every paragraph after the first was an unnumbered line under the one item (#819). A task's new siblings are unchecked tasks. Pasted into an unnumbered line under an item, they stay unnumbered lines.

**A plain-text list marked with `•`, `a.`, `(1)` or `(a)` pastes as a list**, a memo's `1.`, `a.`, `(1)`, `(a)` outline nesting by its markers whether or not it is indented, where the lines landed as text with the marker in it or folded into the line above (#825). A capital's initial, as in `J. Doe`, stays text.

**A one-line field joins the lines of a paste with a space**, where it kept the first line and dropped the rest (#814). In an array of one-line rows, each line past the first is a row of its own below, up to the array's `max:`, the last row taking what is left.

**The preview zooms, at one scale for every page.** Every page is drawn at one zoom, where each page was as wide as the pane, so a landscape page came out smaller than a portrait one beside it. The default fits the widest page to the pane's width, capped at 125% of actual size, so a portrait memo in a split pane draws as it did. Ctrl/⌘-wheel, a trackpad or touch pinch, and Mod `+`/`−`/`0` zoom about the pointer, from the floor where the whole page fills 90% of the pane to 200%; the keys step through fixed levels and a continuous gesture holds at 100% as it passes. While zoomed, the pane's corner shows the percentage, and a click on it resets. A resized pane re-fits about the line at its top, and the caret follow scrolls sideways on a page wider than the pane.

**`setZoom(zoom)` sets that zoom**, a fraction of actual size with `undefined` the default fit, where it multiplied the raster's density and left the layout alone.

**The preview's root is a flex column with a stable scrollbar gutter, `touch-action: pan-x pan-y`, and `tabindex="0"`** where the host set none, and a page wider than the pane scrolls sideways inside it.

## v0.24.0 - 2026-10-21

**The `@quillmark/wasm` peer floor is `>=0.129.0-0`.** A footnote, an equation and a definition list, which markdown spells and 0.129.0 imports, open read-only: a body or a block field holding one is held under its note and commits nothing, so a stored row holding one keeps it. A footnote draws as its reference mark, numbered in reading order with its note as the mark's title, an equation as its TeX between its dollars, and a term and its descriptions as paragraphs. A markdown paste that would build one lands as its text, and an equation copied in the editor pastes as its TeX and a footnote as nothing.

**A card's top-level `object` draws as a panel.** Each top-level object joining no `ui.group` is an accordion panel, the one-open-at-a-time chrome a `ui.group` gets, its `title` the header, its `description` beside it, and its properties standing flat inside. The card's other ungrouped fields stand unframed above the panels, which follow in declaration order, then each `ui.group`'s panel in registry order; an object inside an object stays a subform, and an `array` of `object` a record list or table. The card's first panel opens on mount, and a landing on a property inside a closed panel opens it. (#772)

**`ui.layout: flat` is not honored.** A top-level object is a panel whatever it asks, and a nested one a subform. An object alone in its `ui.group` is still named by the group header, read off the group holding one `object` rather than the flag.

## v0.23.0 - 2026-10-19

**`max:` caps a `text` or `richtext` field's characters in the editor.** A field, an object's property, a variant's cell or an array's element declaring it takes no keystroke past the cap and lands a paste up to it, dropping the rest, so the document never earns `validation::over_length`; a value stored past the cap edits down and grows no further. A labelled field draws its count at the end of its label row (`12 / 40`), which the leaf names as its description. The count is the engine's: Unicode characters of the plain text, a line break as one, trailing line breaks and a one-line `text`'s trailing whitespace as none. `VisualStrings` gains `textCount`, and `createField` and `proseLeafPlugins` take `cap`. The workspace pins `@quillmark/wasm` 0.126.2, the release that declares the cap.

## v0.22.0 - 2026-10-17

**The `engines` floor is Node 22**, where it was Node 24, so npm on Node 22 resolves the newest release rather than preferring one from before the floor rose. (#766)

**Nesting stops at 12 levels.** Tab on a list item 12 levels deep, counting list items and quotes, moves the focus on out of the editor, as Tab on an item with nothing above it to nest under does, where it drew the 13th level and the edit was lost on commit. `> `, `- ` and `1. ` there stay text, and the `/` menu offers no list or quote. A paste or a drop that would nest past 12 lands nothing.

**`onActiveLeafChange` names the leaf inside a container.** A focus inside an object, an array, a variant or a matrix reports the property, element, cell or member it is in, `main.contact.email` or `main.keywords[0]`, the path a region and a diagnostic name it by, where it reported the field holding it. A move between two cells of one field reports the cell it moves to. A host comparing `ActiveLeaf.field` against a container's own path stops matching for a focus inside it. `fieldPathForAddr` takes the steps below the field as an optional third argument.

**The `@quillmark/wasm` peer floor is `>=0.126.0-0`.** A field typed `text` mounts a plain-text prose leaf, one line unless it declares `multiline: true`, and a `richtext` field is one paragraph unless it declares the same; `string`, `plaintext` and `inline` are gone from the schema echo, so every text-shaped field is a prose leaf, packing under `ui.compact`, standing as a table column and titling a collapsed row, and the text input draws for a type this build does not know. Emptying a required `text` field writes the empty answer, where the text input a `string` drew removed the field, and its commit re-derives no sibling control, as a `richtext` commit never did. Emptying the prose leaf of an optional cell, `text?` or `richtext?`, at a field, an object's property, a variant's cell, a table's cell or a matrix column, removes its key, so it prints and ghosts `None` again, where it wrote the empty answer and nothing led back to unset; an array's element still holds the empty answer. `reader.resolve()` reports a `text` value as `Content`, so a host reading a `ResolvedField.value` for one reads `.text`. A document a quill seeds pins `name@MAJOR.MINOR`. A card spelling `ui.group` or `ui.groups` loads with `quill::deprecated_groups` on `Quill.warnings` and `sections:` fails the load; the editor draws its accordion off the echo's `ui.groups` as before. A by-value prose leaf's accessible name follows its row, so an element's name reads its index after a remove above it.

**No field draws a required `*`.** A field without a `default:` drew a persistent `*` on its label, announced as "required", and a table cell or an object property without a label named itself with "required" after it; nothing draws or announces obligation now, a field's `description:` being where a quill says whether it wants an answer. A quill dropping a `default: ""` that only marked a field as skippable changes nothing in the editor. `VisualStrings` drops `fieldRequired`, so an object literal typed as it that still names the key fails to type-check.

**A date, an enum, a number or a boolean shares a row with its neighbours without `ui.compact`.** A card-level field of one of those types asks to pack unless it declares `ui.compact: false`, so two of them in a row stand side by side where each took a row of its own; one alone still takes the row. Text, prose, arrays, objects, matrices and variants pack as before: a string or one-line prose under `ui.compact: true`, the rest never. A card-level object's properties follow the same rule, where every short one packed: a string in it takes a row of its own unless it declares `ui.compact: true`, and a lone short property takes the whole row, where it took half. An object nested in it follows the rule too. An array's record, a variant's world and a matrix member's columns still pack every short cell.

**A record row dragged to the edge of the view scrolls it.** Held near the top or bottom of the editor's scrolling pane, or of the page, a row's drag scrolls on toward the rows out of view, and the drop follows whatever the scroll brings under the pointer, a wheel scroll mid-drag included. A drag pressed on a row already at the edge waits for the pointer to leave the edge before it scrolls.

**A record row's drag handle is out of a screen reader's way.** It announced itself as a button that did nothing when pressed; it is now pointer-only, and the row's summary declares Alt+Up and Alt+Down as its shortcuts, the keys that move the row.

**Escape in a number field takes back the edit in progress.** The field returns to the value it holds, or to its default, and leaving it writes nothing, as Escape takes back a card rename. Escape over an entry the field refused clears the refusal with it.

**More controls draw the editor's own focus ring.** A section header, the add-card strip, the format popover's buttons and link field, and the tips card's controls show the themed ring under keyboard focus in place of the browser's outline. A card-kind menu item shows its highlight alone, as the field's list of choices does.

**An un-renamed card's title draws at the label ink.** It took the browser's placeholder grey, brighter than the labels beneath it in dark mode.

**Copying from a table pastes into a spreadsheet or a document as a table.** `Mod-C` over cells held by a grip, a sweep or select-all writes them as a table and as tab-separated text, where it wrote nothing; a selected table copies the same way, where it wrote the text `[table]`, and pasted back into the editor it is the table it was. A paste into a table still lands inside the one cell under the caret.

**Tab out of a table leaves it.** Tab past an empty last row moves the focus on from the table, where it first stopped on the add-column and add-row bars, which drew only once focused. The bars are the pointer's: a row is still added from the keyboard by Enter at the last row or Tab past the last cell, and adding a column takes the pointer.

**A code block names its language.** A fence carrying a language, typed as ` ```rust ` or arriving in an import or a paste, draws the language as a small label in its top corner. The label is read-only; the language is changed in source mode.

**A table aligns by column only.** The cluster of left, center, right, top, middle and bottom that rose over cells swept by the pointer is gone, and nothing in the visual editor aligns a single cell; a held column's cluster and Shift+Left and Shift+Right align a column, as before. A cell that arrives aligned from markdown or an import keeps its alignment through every edit and draws it, until a press on its column's alignment returns it to the column's. `TableChromeStrings` drops `tableAlignTop`, `tableAlignMiddle`, `tableAlignBottom` and `tableCellAlignment`, and `VisualStrings` with it, so an object literal typed as either that still names them fails to type-check.

**A task item is edited in place.** A body holding `- [ ]` or `- [x]` items opens editable, where it drew read-only under the held note, and each task item draws a checkbox ahead of its text that a click ticks or clears, one `Mod-z` taking it back. Enter in a task item opens an unticked one. A task item still comes from source mode or a paste of markdown text; typing `[ ] ` makes none.

**A preview click into a table row leaves the row's columns on the header's in Safari.** The arrival wash was a box added inside the landed row, and WebKit sized that row's columns by its own contents from then on, its first column widening past its header. The wash is now a plane every landing target draws from mount, and a landing only plays it.

**`Mod-K` adds a link.** Over selected text, `Mod-K` opens the link field the format popover's Link button opens, filled with the link the text already carries and offering to remove it; over no selection it does nothing and the browser keeps the key. The Link button's tooltip names the shortcut. A link typed into that field over text in a table cell now lands in the cell, where it was lost.

**The format popover draws six buttons.** The anchor button, which marked the selection with an invisible handle and changed nothing on screen, is gone until comments arrive to use it. Anchors already in a document are kept through every edit. `formatAnchor` and `formatAnchorTitle` stay in `VisualStrings`, drawn nowhere.

**Undo in a table puts the caret back where the edit was.** Undoing typing in the middle of a cell left the caret past where the text had been, and undoing a row added by Enter or Tab left it at the end of a cell, sometimes the one beside it; it now returns to the cell and the place in it the undone edit was made from.

**The editor's default words read as a writer's.** The format popover's tooltips spell their shortcuts as the keyboard does, `Bold (⌘B)` on a Mac, iPhone or iPad and `Bold (Ctrl+B)` elsewhere, where they read `Mod-B`; the italic button reads `Italic` where it read `Emphasis`. The add-card strip reads `Add card` where it read `+ Add Card`, and a card of a type the document does not declare reads `Unknown card type … Its content is kept.` A host's own wording for these keys is untouched.

## v0.21.0 - 2026-10-12

**The `@quillmark/wasm` peer floor is `>=0.125.0-0`.** A card grouping its fields under the legacy `ui.group` lists them in display order, its ungrouped fields first and then each group's in registry order, where it listed them as declared, so the editor draws and a new card seeds them in that order; a card declaring `sections:` lists them the same way. An object alone in its group carries `ui.layout: flat` and draws without a frame of its own. A value a plate prints itself surfaces no preview region, so a click on it lands on nothing unless the plate prints it through `qm.ink` or claims it with `qm.region`.

**Enter on an empty last row of a table leaves the table, and ArrowLeft and ArrowRight cross cells.** Enter on a table's last row, while it is empty, removes that row and puts the caret after the table, as Enter on an empty list item leaves the list; a table always keeps a row under its first. ArrowLeft at the start of a cell and ArrowRight at its end move to the neighbouring cell in reading order, a row's end wrapping to the next row, and stop at the table's first and last cells.

**In a table, a grip holds a line and a sweep holds cells.** Backspace over cells swept by the pointer clears their text and keeps every row and column, where a sweep spanning a whole row, column or the table deleted it; an arrow over a sweep lets go of it, and the cell alignment buttons rise over a sweep alone, where a row's grip raised them too. A line its grip, Escape or `Mod-A` names deletes on Backspace and steps on an arrow, as before. `Mod-Shift-L`, `Mod-Shift-E` and `Mod-Shift-R` align nothing, so `Mod-Shift-R` is the browser's hard reload again.

**A column's alignment clears its cells' own.** Left, center or right pressed on a held column, or Shift+Left and Shift+Right, sets the column and returns each of its cells to it as one step `Mod-z` takes back, where a cell aligned over a sweep kept its own alignment and the press on its column changed nothing on screen.

**A card's delete from the keyboard leaves the caret at the end of the title it hands focus to.** The title's text was selected, so the key that pressed delete, pressed again, replaced it. A click or Tab into a title still selects it.

**A table draws rounder and even.** Its frame and its header round at the radius a card takes, every line between cells draws at the frame's strength, and the header's band steps toward the ink at both poles, a shade lighter than the card in dark where it drew darker. A grip is a short pill centred on its line, its marks at the label ink, and only a cell under the pointer draws its row's and its column's grips, nothing showing at rest.

**Backspace edits only its own block.** At a heading's start it turns the heading into a paragraph, where it joined the heading's text onto the line above. At the start of any list item it lifts the item out of its list, a nested item one level, where an item after the first merged into the one above; the items after a lifted one keep their numbers, and the press after joins the line onto the list. Delete at the end of an item lifts the item below the same way. Beside a code block or a table, Backspace and Delete step the caret into it, where Backspace retyped a code block to a paragraph and selected a table; an empty line under either goes with the step.

**A fence fires on Enter and keeps its language.** ` ``` ` stays the text it was typed as until Enter at the end of its line, so ` ```rust ` then Enter makes a code block carrying `rust`, where the fence fired on the third backtick and no language could be typed. Backspace right after takes it back. ↓ on the last line of a code block nothing follows opens a line below it.

**A record row moves by a drag handle.** An `object` row's ↑/↓ buttons give way to a grip hung off the row's start edge, as a table's row grip is, and out of sight until the pointer is on the row: drag it and drop on the row to land at, a rule marking where it goes. Alt+↑/↓ from anywhere in the row moves it as before. The `arrayMoveUp` and `arrayMoveDown` strings are replaced by `arrayDrag`.

**"Type / to insert" fades in once the caret rests on an empty line**, where it drew at once, so typing on through Enter never flashes it.

**`Mod-A` in a table cell grows a step a press**: the cell's text, then its row, then every cell, then the whole field. With every cell held, Backspace deletes the table.

**Typing over a selected table writes into the empty paragraph after it**, where it opened a new paragraph above that one. An empty heading or code block after the table is left as it is.

**A selected table's outline goes when the selection does.** A cell taking the caret back, by a click or by Tab, moves the selection off the table, where the outline stayed up around the cell being typed in. A node selection is drawn only while its field holds the focus, so moving to another field leaves no outline behind.

**A paste from Google Docs keeps its bold, italic, underline and strike.** Docs writes each run as a span styled inline and wraps the whole copy in a `<b>` stating a regular weight, so a paste arrived entirely bold with the runs' own formatting dropped. A `<span>`'s `font-weight`, `font-style` and `text-decoration` read as the marks they spell, and a `<b>` stating a regular weight is no bold. An underline inside a link is the link's own, and the same style on a cell or a heading is that block's face rather than a mark, so a table pasted from Docs keeps its header's bold and a Sheets header stays plain.

**Backspace right after a markdown shorthand takes it back.** Backspace on the press right after a shorthand fires (`# `, `- `, `1. `, `> `, a fence, `---` or a mark's closing delimiter) leaves the text it consumed, where it joined the line upward or did nothing. It holds in a table cell and a `richtext(inline)` field too. A slash pick keeps its result.

**A URL pasted over selected text links the text.** Where the clipboard's text is one URL naming `https:`, `http:`, `mailto:`, `tel:` or `ftp:` and the selection lies within one block, the words stay and take the link, in any field that takes links and in a table cell, where the URL replaced them. Text around the URL, any other scheme, and a selection crossing blocks or inside a code block paste as before.

**A slash pick or a block shorthand scrolls its caret into view.** A heading, list, quote, fence or divider opened at the pane's bottom edge brings the caret up past the fold, as typing does.

**A date emptied under the caret writes nothing until the caret leaves.** A Backspace that empties a segment holds the field empty, the segment drawing its hint where the default's digits drew beside the ones still standing; leaving writes the blank `""` where every segment is empty and otherwise puts the stored date back. Over a `default:` the blank stays blank, where the emptied date unset and the default's digits came back; with no default it unsets. An edit that leaves every segment filled still writes at once.

**The required `*` is drawn at the label's ink.** It drew in `--qm-danger`, which now marks diagnostics and the delete glyph alone.

**A field's guidance glyph rests faint until its field is hovered or focused.** The circled i draws at the idle opacity and comes up while the pointer is over its field, the focus is in it, or its description is open; a section header naming a lone field lifts it the same way.

**A switch or a matrix tick at its `default:` draws on the default rung.** A checked switch's track and a held tick's box fill with the accent stepped toward the card, as a printed default's text steps off the ink, and an array's or a matrix's default rows draw their switches the same way. A switch defaulting to off draws as before.

**The enum list's unset row is tagged `Default` or `Unset`.** `Default` where the row ghosts a member the render prints, `Unset` where it ghosts none. `VisualStrings` gains `enumUnsetTagNone`, the second word, so a whole `VisualStrings` literal fails to type-check without it, and `enumUnsetTag` reads `Default`, capitalized.

**The format popover waits for a keyboard selection to stop.** A selection made without a press raises it once the selection has stood still for 450ms, so a Shift-arrow run or a select-all raises nothing on its way; a pointer's release still raises it at once, and an emptied selection lowers it at once.

**Glyphs and popover gaps follow the theme.** The guidance glyph, the enum chevron, the format popover's marks and the tips card's foot glyph draw at the chrome glyph size, 14px, where the guidance glyph drew at 13px and the format marks at 15px. The format popover, the enum list and the add-card menu stand off their anchors by a multiple of `--qm-space`, at the same gaps under the default dial.

**A card the add strip makes takes the focus.** It lands at the new card's first field, else its body, else its title, once the scroll that centres the card has run, and a pick off the kind menu hands no focus back to its trigger. `insertCard` moves no focus, so a host inserting a card keeps the focus where it has it.

**A card's delete rests hidden with its move arrows, and a delete hands the focus on.** The header's controls show together while the pointer or the focus is in the card, and delete stays in the Tab order. A delete from the keyboard, or one a host makes while the card holds the focus, moves the focus to the title of the card before, else the card after, else the add strip; a pointer's delete leaves it where the press put it.

**Renaming a card writes once, on blur or Enter.** The title is one `onChange` and one `$ext.editor.title` write per rename, where each keystroke was one, and Escape restores the title without writing.

**A card fades in and out of the stack while the cards past it slide.** An insert or a removal, from the chrome or a host's verb, moves the cards below it over the motion rung that a reorder takes, and the reduced-motion setting collapses it.

**The add strip between two cards shows a plus while it shows, and hides at the fast rung.** The glyph is sized off the strip's height, so a turned-down `--qm-space` shrinks it with the strip.

## v0.20.1 - 2026-10-10

**ProseMirror is pinned at `prosemirror-view` 1.42.6, which closes the paste-handling XSS of GHSA-c8x8-7fp4-3x9w.** The other pins move with it: `prosemirror-model` 1.25.12, `prosemirror-transform` 1.12.2, `prosemirror-commands` 1.7.2, `prosemirror-history` 1.5.1 and `prosemirror-gapcursor` 1.4.1. A consumer overriding `prosemirror-view` to reach the fix can drop the override.

## v0.20.0 - 2026-10-10

**An empty line under the caret says `Type / to insert`.** In a body or a block `richtext` field, the empty line a focused caret holds carries a faint hint naming the key that opens the slash menu there. It goes once the line holds text or the field loses the focus, and an empty field's own placeholder stands in its place. `SlashStrings` gains `slashHint`, and `VisualStrings` with it, so a whole `VisualStrings` literal fails to type-check without it; `CreateFieldOpts.slashStrings` carries it to a leaf.

**Markdown text pasted into a body or a block `richtext` field lands parsed.** Where the clipboard holds no HTML, text in which a line opens a bullet (`- `, `* `, `+ `), a numbered item (`1. `, `1) `), a heading (`# `), a quote (`> `), a fence or a pipe table's delimiter row arrives as the structure it spells, read as the source editor reads it, where it arrived as its characters: a list drafted in Notepad or copied out of an LLM chat keeps its items and their nesting, and its headings, marks, fences and tables come with it. Text with none of those line heads stays literal, a paste as plain text keeps the text, and an inline or a `plaintext` field never parses. A line break inside a paragraph is markdown's, a space, so lines with no blank line between them join into one paragraph.

**A table's first row is set as a header or a body row in the visual editor.** While the first row is held, by its grip or Escape from one of its cells, a toggle under its last cell draws the row as the header or as an ordinary row, as one undo step. Markdown spells a table with no header `<qm-table headless>`, which the preview lays out with no header row. `TableChromeStrings` gains `tableHeaderToggle`, and `VisualStrings` with it, so a `tableStrings` passed to `createField` that returns the whole set fails to type-check without it.

**A table cell's alignment is set in the visual editor.** A held row or block of cells raises a cluster over its first cell with left, center and right and top, middle and bottom; a press aligns every held cell, as one undo step, and a press on the alignment they all hold returns them to their column's. `Mod-Shift-L`, `Mod-Shift-E` and `Mod-Shift-R` align the held cells, or the caret's cell, left, center and right. Markdown spells a cell's alignment `<qm-cell align="…" valign="…">`, which the preview lays out. `TableChromeStrings` gains `tableAlignTop`, `tableAlignMiddle`, `tableAlignBottom` and `tableCellAlignment`, and `VisualStrings` with it, so a `tableStrings` passed to `createField` that returns the whole set fails to type-check without them.

**A table column's width is set by dragging its border.** Each border between two columns carries a handle in the band above the header row; a drag moves the border and its release writes the table's column widths as one undo step, which markdown spells `<qm-table widths="…">` and the preview lays out. A double-click on a border returns the table to auto-fit. A table holding widths draws its columns in those proportions across the field, as the page does.

**A described field is one Tab stop, and `Mod-/` raises its description.** The guidance glyph beside a label is out of the tab order, where it was a second stop that opened its popover over the form. `Mod-/` on the control raises the description that control carries and lowers it again; Escape or focus leaving the control lowers it too. Hover and tap are unchanged. A table cell carries its column's description in `aria-describedby`, so a screen reader announces it and `Mod-/` reaches it from any cell.

**The `@quillmark/wasm` peer floor is `>=0.124.0-0`.** A table cell's `text` carries a `\n` as a line break, which the cell draws as one and markdown spells `<br>`. An inline `<br>` in a body is a hard break, where it rendered nothing, and one in a `richtext(inline)` field's value carries `validation::not_inline`, which blocks the render, so the field draws that diagnostic until the `<br>` is removed. A `qm-*` element pair and a task item (`- [ ]`, `- [x]`) import as content no node of the editor holds, so a body holding either draws read-only under the held note, where its first edit would store it without them. A table's `widths`, `align` and `headless` and a cell's `align` and `valign`, which the preview lays out, ride every table edit, where a cell edit dropped them. `importMarkdown` returns `{ content, warnings }`, which `renderTip` and `declaredContent` read through.

**The slash menu offers `list` and `numbered-list` at any caret in a block leaf.** A pick at a block's head wraps the block, as before; mid-block it wraps the whole block, and at the end of a non-empty block it opens a fresh empty item below it, where past a block's head the menu offered `table` alone. In an item's first block the lists are offered only at its end, where the fresh item opens a sub-list under the text. `subparagraph` is a second name for `list`, so `/sub` reaches the bullet. The `- ` and `1. ` shorthands fire at a block's head alone, as before.

**A table pasted into a body lands as a table island.** An HTML `<table>` on the clipboard, which Word, Google Docs, Excel, Sheets and a browser all write, or, where the clipboard holds no HTML, text whose every line is tab-separated, arrives as an island whose first row is the header, where it flattened to its cells' text. A cell keeps its text, its line breaks and the marks the source spells as tags, a bold or italic of Word's or a web page's, a link, a code span, and none of the source's fonts, colours, borders, widths or padding; a merged cell splits into plain cells. A paste as plain text keeps tab-separated text as text, and a paste inside a cell is the cell's own, inline.

**Shift-Enter in a table cell inserts a line break.** The cell stores it as one `\n` in its text, which markdown spells `<br>` and the preview typesets as a line break, and a cell holding one draws it as a break. Enter is the next row, as before.

**A table column's alignment is set in the visual editor.** While a column is held, by its grip, a sweep or an arrow, its header cell draws three toggles under it, left, center and right, the column's own pressed; a press writes that alignment as one undo step and keeps the column held. Shift+Left and Shift+Right step the held column through the same three. The alignment is the delimiter row's `:---`, `:---:` or `---:`, which advanced mode was the only route to. No toggle returns a column to no alignment; `Mod-z` and advanced mode do. `TableChromeStrings` gains `tableAlignLeft`, `tableAlignCenter` and `tableAlignRight`, and `VisualStrings` with it, so a `tableStrings` passed to `createField` that returns the whole set fails to type-check without them.

**A prose element or prose cell follows a write that lands under it.** An array's prose element and a subform's prose cell, an `object`'s property, a variant's cell or a matrix column, read their content again through `reader.getContentAt` wherever the form's re-derive, which every field and structure edit runs, hands down a value that moved, and replace the view where the read differs from what the leaf last committed or took. A write from the source view, another author or another surface is what the next keystroke edits, where the leaf kept the content it mounted over and its next keystroke wrote that back over the write. The hold is judged again of each replacement, so a value gaining a list holds the leaf before a keystroke can flatten it, and one becoming a single plain paragraph releases it. The leaf's own commit comes back through the same re-derive and replaces nothing, so its caret and its undo history stay.

**A subform's block `richtext` cell over a table or an image is held.** A subform cell declaring `richtext` without `inline`, an `object` field's or row's property, a variant's cell or a matrix column, mounts no island view, so an island in its value drew as its placeholder tag, `[table]` or `[image]`: a selectable atom no view edits, which a Backspace, a Delete or a paste over it took out of the store unseen. A cell whose content carries an island draws it read-only, as a focusable read-only textbox with the `proseHeld` note in its box, and commits nothing, as a one-line cell over structure does. The hold is judged of each mount and each replacement, so a write bringing an island holds the cell before a keystroke can reach it, and one taking the last away releases it.

**An embedded `richtext` leaf raises the formatting popover.** An array's `richtext` element and a subform's `richtext` cell, in an open `object` row, an `object` field or a table's prose column, took Mod-b, Mod-i and Mod-u through its own keymap but drew no popover over a selection, the popover reaching a leaf only through a field's controller, which a by-value leaf does not register. The leaf announces itself on focus under the field it stands in, so a selection in it raises the popover and a toggle commits by value, as a keystroke there does. The anchor button is withheld over it, a by-value leaf's anchors being dropped on the parent's write, and a `plaintext` element or cell and a held one raise nothing.

**An open matrix's add box adds what is typed.** The box is a plain text input, where it was a combobox offering the items across the document's checklists that the typed words named: Enter adds the words, trimmed, as an item's `title` under an id minted from them, past every id the list holds, and clears the box. A title the list already carries, in any spelling, adds a second item under its own id. `VisualStrings.matrixAddNew`, `matrixIn` and `matrixHeldTag` are deleted, and a `strings` literal carrying them fails to type-check on the excess keys.

**A field's guidance holds under a pointer resting at the edge of its info button.** The surface stands its offset clear of the button's target, the tap floor around the glyph, rather than of the glyph, which sets it that floor's overhang further out. Off the glyph it cleared the target by half a pixel, which the surface's rounding to the device pixel could spend: on a page zoomed out, or at some fractional pixel ratios, it landed on the target's edge, where a resting pointer left the button for the surface, closing it, and found the button again as it went, opening and closing it in a loop. A surface standing over its field and one riding the label rung both did.

## v0.19.0 - 2026-10-06

**The `@quillmark/wasm` peer floor is `>=0.123.0-0`.** An open matrix's added item whose `title` is `""` or whitespace alone carries `validation::enum_violation` at its key, which blocks the render, so emptying an added item's title input draws that diagnostic under the item until a title is typed. A number under a `boolean` field prints by whether it is non-zero, as its switch already draws it, so `1e-17` prints on where it printed off, and a comment drops the whitespace ending its line. An options object, `Addr` or `CardInput` that is not a plain object throws; every one the components pass is plain.

**A bare value under an `array` field draws as one row.** The render reads `letterhead_caption: YOUR SQUADRON HERE` under an `array` as the one-element list it spells, and the field draws that row, where it drew a row per character, each empty under `richtext` or `plaintext` items, and threw on every edit, add, remove or move. The first gesture writes the list whole.

## v0.18.0 - 2026-10-05

**The `@quillmark/wasm` peer floor is `>=0.122.0-0`.** Only `true` and `false` are booleans, so a document's unquoted `no`, `off` or `yes` draws as the text written in a text field, where it drew `false` or `true`, and under a `boolean`, `number` or `integer` field it carries `validation::type_mismatch`. The boolean switch draws a stored value as the render reads it, a `"False"` or a `0` off, and one the render refuses as an absent value, where it drew any non-empty string on.

**The `svelte` peer floor is `^5.33.0`.** The components write an assigned `$derived`, `{@attach}` and `$props.id()`, which a compiler below the floor refuses, and the card's `:has()` rules, which one below 5.24 drops as unused; `/visual`'s `bits-ui` peers `^5.33.0` itself.

**The package's declarations type-check under TypeScript 6, `skipLibCheck: false` included.** `noUncheckedSideEffectImports`, on by default, refuses a side-effect import no declaration answers. The `./preset` export carries a `types` condition over an empty declaration, and the shipped `.d.ts` files carry no stylesheet import, so neither `import '@quillmark/svelte/preset'` nor a subpath's declarations ask for a `*.css` declaration or compiler setting of the consumer's own.

**The development-build `rebind-ignored` throw follows `esm-env`'s `DEV`.** A once-bound prop swapped in place throws after its report under the `development` export condition, or, under neither condition, where `NODE_ENV` is set and not production, as a test runner sets it; elsewhere it reports alone. Only a Vite development build threw before.

**An array's object rows open independently.** A press on a row's summary opens or closes that row alone, an added row opens beside the rows already open, and a landing opens the row it names and leaves the rest as they stand. A preview click into one entry of a record list folded the entry the author was in, the list having held one row open at a time.

## v0.17.0 - 2026-09-30

**The `@quillmark/wasm` peer floor is `>=0.121.0-0`, and a matrix member is held by being present.** A tick writes the member, its columns or the bare `true`, and an untick removes it, where both wrote `held`; a retick in the same mount restores the columns the untick took. A mapping naming no `held` draws ticked. A member's own address is its tick, so a landing on `<field>.<member>` focuses it and a preview click on a row a plate claims there lands on it. An edit to a member that stores `held` writes it back without it. An unset matrix whose `default:` holds members draws that set at the default rung, and the first gesture writes it; unticking the last member of a matrix with a `default:`, or of a `matrix?`, writes `{}`, nothing held.

**An open matrix takes added items, and its add box searches the document first.** Under `open: true` the list ends in a combobox: typing offers the items of every card-level checklist in the document that the words name — `flt cc` finds `Flight CC`, `jqo` finds `Joint Qualified Officer` — then an option to add the typed words to this list. Enter alone takes a result only where every word names it whole or as an opening; a looser one is taken by an arrow or a press. Picking a result ticks it where it stands and lands on it; adding writes `{title}` under an id minted from the title and lands in the item's first column. An added item draws after the roster in id order, with a fixed tick, its title as an input and a remove. `VisualStrings` gains `matrixAdd`, `matrixAddNew`, `matrixIn`, `matrixHeldTag`, `matrixItemTitle` and `matrixRemove`.

**A subform may be flat.** An `object` declaring `ui.layout: flat` draws no vertical and no rung, its properties standing at the depth of the fields around it. Alone in its group, it draws no label either: the section header names it and carries its description as a hint.

**A row of controls lines up on its first line.** A table row's cells stand at its top, where they centred on a prose cell that wrapped, and the row's remove glyph stands on that line too. A switch centres on a box's first line (`--_qm-box-line`), so it sits level with the boxes beside it in a section's row, a subform's and a table's. A table's prose column floors at twice a column's width (`--_qm-track-prose`), so a cell that wraps holds a phrase to the line rather than a word.

## v0.16.0 - 2026-09-30

**`@quillmark/svelte/core` and the root import no stylesheet**, so `init` runs where there is no document. Under a dev server the entry's `theme.css` import was served as a module writing a `<style>` into the page, so importing `/core` in a Web Worker threw `document is not defined`. `/visual` and `/preview` import the theme themselves, so a mounted surface is styled as before.

**The `@quillmark/wasm` peer floor is `>=0.118.0-0`, and an added card carries its kind's `seed:`.** Add writes the document's `$seed` overlay for the kind where it carries one, else the kind's `seed:` from `Quill.yaml`, its `$body` included; the overlay replaces the kind's seed whole. A document's `$seed` draws the warnings the card it seeds would: an undeclared key below a seeded field, a cell outside its variant world, a `$body` that is not markdown, and a seeded array past its `max:`.

## v0.15.0 - 2026-09-29

**The `@quillmark/wasm` peer floor is `>=0.117.0-0`, and nothing ghosts an example.** The schema carries no `example:` and no `body.example`, so an unset free-text field with no `default:` that prints draws nothing, where it ghosted its `example:` at rest and on focus, and an optional cell keeps `None` while it holds the focus. An empty body ghosts its resolved `default:`, else the `bodyPlaceholder` wording, else `bodyGhost`, on every kind. The codec's `example` option and `FieldController.setExample` are deleted, and a prose leaf's ghost is `data-placeholder` alone.

## v0.14.0 - 2026-09-27

**A date field holds `today`.** A field storing `today` draws the render date's digits at the default rung, where it drew an empty field. A **Today** toggle at the end of a `date` field (a `datetime` holds no `today`) writes `today`, and pressed again writes the digits it showed; `T` in a segment writes `today` too, and a segment edit writes a whole date. While off, the toggle is hidden until the pointer is over the field or the focus is in it. A `default: today` presses it at the default rung while the field is unset. `VisualStrings.dateToday` is its label.

**A number field types plain decimal only.** A keystroke that would leave anything but an optional sign and digits, and for a `number` a `.` and an exponent, does not land, where the field took any text; a `number`'s `,` lands as `.`. A paste, a drop and a deletion land as they come. A settled entry outside that grammar is refused onto the field where it committed what `Number()` read: `0x1F` as 31, `1.000` in an `integer` as 1, and `Infinity` as a bare `null` key with no diagnostic.

**A body edited back to empty ghosts nothing**, as a field's prose leaf does: its `body.example`, `strings.bodyPlaceholder` or `Write…` goes at the leaf's first edit and does not return when the text is deleted.

**A collapsed `object` row and an untitled kind's card are named by their first short text cell alone.** While that cell is empty, a row reads its indexed name and a card its humanized kind, where both read the next short text cell that held words, so which cell names an instance is the schema's to say and does not move as values are typed.

## v0.13.0 - 2026-09-26

**The `@quillmark/wasm` peer floor is `>=0.116.0-0`.** **A label is the quill's top-level `title`**: a field's label, a subform property's, a table column's and a card header's read `title` where they read `ui.title`, which the artifact refuses at load. A `{field}` token in a title is a load error too, so a card header is the kind's literal title and no longer follows an edit to the field it named, and a collapsed `object` row summarizes by its first short text cell, the `items.ui.title` template gone. **A card of an undeclared kind renders**: the preview opens over it and leaves it out, where the engine refused the document, and the editor still draws it in its recovery shell. **A seeded card is empty**: an added card carries the document's `$seed` overlay for its kind and nothing else, where it carried every field's `example:` and the kind's `body.example`.

**An empty free-text field ghosts its `example:`.** An unset `string`, `plaintext` or `richtext` field whose `default:` prints nothing — none declared, or a type-empty one such as `default: ""` — shows its `example:` in the empty control, at rest and on focus, with no prefix, and a subform's, a variant's and a table's cells show their own; an optional cell shows it in `None`'s stead while it holds the focus. A number, a date, a boolean, an enum and an array show none. A `richtext` example ghosts as the text it renders rather than as its markdown. A prose leaf's ghost now wraps and grows the leaf past its first line, where it hung over what followed; an inline leaf's keeps to its one line. `createField` takes `example` and its controller `setExample`, beside `placeholder` and `setPlaceholder`.

**A `default:` that prints is the value an unset field holds, and the first edit takes it.** A text or number input holds the default as its text, where it ghosted it as a placeholder; a `richtext` or `plaintext` leaf holds its content, where it ghosted nothing; an array holds the declared elements as its rows, where it drew an empty list; an enum's trigger and a date's segments draw the default as before. All of them draw at a new ink rung between a written value's and the label's: near enough to read as the answer the render prints, a step off a written one. Nothing is written until an edit, which writes the whole value as authored with the edit in it, so tabbing through writes nothing: an edit in one of an array's rows, an add, a remove or a move writes the whole array, and entering a date seats its default so that a segment edit writes a whole date. A keystroke typed and removed pins a text or prose leaf's default; a number writes on `change`, so one typed and removed writes nothing. `createField` takes `fallback` and its controller `setFallback`, and marks the editable `data-default` while it holds one. A field's prose leaf drops its `None` ghost at its first edit, which answers the field: emptied, it holds an empty answer, which prints empty. `createField` takes `placeholderUntilEdit` for that; a body's invitation, without it, returns whenever the leaf is empty.

**Emptying a text field over a default that prints writes `""`**, the empty answer, where it unset the field and the default came back; removing the last of an array's default rows writes `[]`. Where unset prints nothing — no default, a type-empty one, an optional cell — emptying still unsets. A text field commits the clear as it lands, where it waited for blur. A number has no empty answer: a blank one still unsets, and its input takes the default back.

**An empty body ghosts its kind's `body.example`**, as the text it renders, behind a resolved body `default:` and ahead of `strings.bodyPlaceholder` and the built-in `Write…`.

**An optional cell (`t?`) draws as its base type.** A `string?`, `integer?`, `enum?`, `plaintext?` or any other suffixed cell takes the control its type takes without the `?`, where it fell through to a text input, and draws no required `*`. Unset, it ghosts `None` in a text or number input, an enum's trigger and a prose leaf: the new `strings.optionalGhost` key. An answered one ghosts nothing, an empty answer included. Emptying a text or number input unsets one again; an answered prose leaf or `boolean?` has no gesture back to unset, and emptied, a prose leaf holds the empty answer, which prints empty where unset prints `none`. An unset `boolean?` stands its thumb at the track's centre and takes the `checkbox` role, announcing `mixed`; a press answers it.

**A card of a kind that declares no `title` is named by its own first short text cell**, after its `$ext.editor.title` rename and before the humanized kind, where it read the humanized kind, and follows the field as it is typed, a one-line prose field included. The add menu and the recovery shell's retype select name a kind by its `title`, where they humanized its key.

**The preview paints at twice the box at the least.** Its raster density is `devicePixelRatio` floored at 2, so a 1× display and a fractional one (1.25, 1.5, browser zoom) downsample a denser raster rather than resampling one at their own ratio, which left small text soft. A display at 2 or above paints as before; below it, a mounted page costs up to four times the pixels it did.

**A page's canvas fills its slot.** It was sized in pixels from each paint's result, so between a resize and the repaint after it the ink sat off the box the click and scroll geometry measure. It is `100%` of the slot now: a resize stretches the raster in place until the repaint sharpens it.
**A block `richtext` cell on a record row holds paragraphs and lists.** An `object` property declaring `richtext` without `inline` mounts the block schema and spans the subform's row, where it mounted one textblock beside a sibling cell and its first edit committed a list back as one joined paragraph. A by-value leaf that stays one textblock — an array element, whatever its `items` declares, or a `plaintext` cell — over anything but one plain paragraph draws its content read-only with a note, as a focusable read-only textbox, and commits nothing; the trailing newline a YAML `|` scalar keeps does not count. `VisualStrings.proseHeld` is the note's wording.

**A `plaintext` field without `inline` is multi-line.** It mounts a mark-free schema of paragraphs and hard breaks, the shape `Content::is_plain` admits, where it mounted one textblock whatever it declared and its first edit committed an address's lines back joined by a space. Enter and Shift-Enter each open a line, one stored `\n` either way, and the leaf draws the value line for line: no gap between its paragraphs, so a boundary reads as the one line down a break does rather than as a blank line the value does not hold. Its clipboard text is literal, a paste keeping a blank line and a copy writing its lines back joined by `\n`. `inline` narrows a `plaintext` field to one textblock as it narrows a `richtext` one, and an array element stays one textblock whatever it declares. A subform cell of the type spans the row as a block `richtext` cell does, and is held over content the artifact's `isPlain` refuses, its marks aside, since those the decode drops and the next commit heals. It is no longer a short cell: a collapsed row does not summarize by it, and `ui.layout: table` declines for an array whose row holds one. **`createField`'s `plaintext` no longer implies `inline`**: a `plaintext(inline)` leaf passes both.

**A `plaintext` field's edit rests as its literal string.** A top-level `plaintext` leaf, `inline` or not, commits its whole text through the typed writer, where it committed a content object through `overwrite` and `applyChange`: `toMarkdown` emits a content object as markdown, so a saved document read the value back changed — a line break spelled as a trailing backslash, a `*` and a trailing space escaped, a blank line doubled, a trailing newline dropped and a leading one doubled. A refused write reports `commit-lost` and takes no overwrite fallback, the content object being the rest form that corrupts. `getStored` on such a field reads a string after an edit where it read a `Content`. A field whose type or `inline` changes under its name, by a quill swap or a card's kind, remounts its control rather than committing on the old one's schema.

**A field over a stored value its schema cannot hold is held.** A `richtext` or `plaintext` field declaring `inline: true` over anything upstream's `isInline` refuses — a list, several paragraphs, an image, stored by the source view, an import or any other write straight to the store — and a `plaintext` field without it over anything `isPlain` refuses, its marks aside, draw their content read-only on the block schema, as a focusable read-only textbox with the `proseHeld` note in its box, and commit nothing, where an inline one drew the value joined into one line and its first edit stored that. The hold is judged of the value each mount and re-hydrate reads, and every set of diagnostics the editor routes to such a field re-hydrates it, so the re-validation after an external write releases the hold or takes it before a keystroke can commit. The trailing newline a YAML `|` scalar keeps in a `plaintext` value does not hold a field either, and an `inline` leaf drops it rather than drawing it as a trailing space. `createField` takes `heldNoteId` and `onHold`, and `applyExternal` re-evaluates the hold; a re-hydrate keeps the caret's offset and no longer fires `onCaretMove`, so a leaf the caret is not in reports none. A by-value leaf judges its narrowing by upstream's `isInline`.

**An enum draws its blank as the quill's `ui.blank_title`.** A stored `""` on the closed control, and the unset row and closed control of a field whose `default:` is blank or absent, read the declared label where they read an em dash, at a card field, an object property and a variant's discriminant alike. The em dash stands where no label is declared, and the list still offers no row for the blank.

## v0.12.0 - 2026-09-23

**The `@quillmark/wasm` peer floor is `>=0.115.0-0`, and the surface draws what that release typed.** A card kind declaring `body.enabled: false` warns at load (`quill::bodiless_card_kind`), which a host surfacing load warnings will show. **An island stores its value, not its provenance**: the island node and its clipboard form drop `loss` (`data-qm-island-loss`), which the artifact no longer carries. **A block island's line is a `para`**: a table decodes off the island backing a lone slot rather than off an `island` line kind the artifact no longer has, and lands through the `delta` and one island op. Stored rows spelling either retired form still open. **A typed dictionary's property may open a variant world** (`header.classification`), and the subform draws it as a card-level variant draws: the discriminant's select, the live world's cells a rung in, a landing and a diagnostic walking into it by its path.

**The mirror reaches the schema's depth.** A nested `array`, `object` or `matrix` property mounts its own control at the next rung of the subform, where it stood a line saying to edit the field from the source view. Depth is bounded by what is open, not by the schema: a repeater inside an open row is collapsed rows again, one open at a time, so an open row under an open row is one figure two rungs in, whatever the schema declares. A nested container takes the subform's full span. **An open `object` row's subform hangs a rung inside the summary that disclosed it**, where it stood at the row's own edge, and takes the list's own gap from that summary with the wider rung against the rows either side: its stroke rises out of the disclosure's column rather than running collinear with the box above it and the sibling row below. A variant's cells and a matrix member's columns keep the flush edge, standing beside the cell they are stored with rather than under it. Commit stays by value all the way up, so an edit in a nested cell re-encodes the field whole, as an element's does. **`VisualStrings` loses `nestedUnsupported`**: nothing stands where it was drawn, and a consumer passing the key is passing one the type no longer declares. A subform is now a query container over its own width: its tracks step at the widths a section's do, over the width its properties actually get, so a subform three rungs in draws the count its box carries rather than the section's. A consumer that relied on a nested subform inheriting the section's `--cols` sees it step down where its box is narrower.

**An `object` row reorders.** ↑/↓ on the row's head, disabled at either edge, and Alt+↑/↓ from anywhere in the row as the keyboard twin, the nearest row answering, so a press in a nested row never moves the record around it, and a cell that takes the key itself — a select opening, a date segment stepping — keeps it; an arrow a move carries to its edge hands the focus to its twin; the array commits whole and the row keeps its session id and everything mounted under it, so no leaf inside it remounts. Scalar and prose rows keep their edit-in-place rule. `VisualStrings` gains `arrayMoveUp` and `arrayMoveDown`, the pair's tooltips, and `arrayRowAction`, which composes each row control's accessible name with the row it acts on (`Remove Authors 2`), a list of strings' remove and a table row's included. The row's remove is one of three slabs over the end of its box now, so a row's summary stands three `--_qm-tap-min` off its end where it stood one.

**A row summarizes by its `items.ui.title`, or by its first short text cell.** A collapsed `object` row interpolates the template its `items.ui` declares with the row's values; absent one, or where it comes out blank, it reads the first `string` or inline `richtext` / `plaintext` cell as text, where it read the first `string` alone and titled a row of prose cells by its index. A `{field}` card title over a variant-bearing enum reads the discriminant member, where it read the container as nothing.

**`ui.layout: table` draws a table.** An `array` of `object` asking for it on the array's own `ui` — not `items.ui` — draws a column per property under a header of the properties' labels, each cell the property's ordinary control with no label of its own, its accessible name the row's and the column's composed, and a last column holding the row's remove alone: every cell of a table row is on the line, so a mis-order is a retype as it is in a list of strings, and the row holds no reorder. The whole of it stands a rung inside the field behind the subform's vertical, every row of it being open. It is the record list's row machine in another presentation: Enter inserts a row below in the same column, Backspace on a wholly empty row removes it and lands in the column it left, and a landing on a cell address lands in that cell. Both keys ride the cell's own control, so they answer from a text or a prose column — a select, a switch and a date segment keep those keys. The request is declined, at every width, where a cell is a block prose leaf: that array draws the record list as before. A container column is refused at load (`quill::table_column_not_flat`), so the surface never meets one. Narrower than its columns the table scrolls sideways inside its own box, the remove pinned to the box's end edge so it never needs the scroll, and a remove pressed lands on the row above's.

**`max:` caps the add chip.** An array declaring it disables the chip at the cap and draws the count beside it (`2 / 3`), which the chip names as its description, and Enter on the last element inserts nothing; a document already past the cap draws nothing for it, `validation::cardinality` being a warning. `VisualStrings` gains `arrayCount`.

**The matrix control.** A `matrix` field draws its roster, one flat `members:` mapping, as one list of real checkboxes in declaration order, each member's title a `<label for>` its tick; a held member unfolds the field's `properties` as columns beneath it, drawn by the object subform at the member's key, and an unheld member's retained columns stay in the document undrawn. Commit is the sparse map whole: a tick writes `{held: true, …columns}`, an untick keeps the columns under `held: false`, a member unheld with no columns leaves the map, and an emptied map unsets the field. The read takes the bare `true` spelling and the member object alike: a mapping is held only where it names `held`, so `{note: x}` draws unticked with its note retained, and a present tick reads held except where the engine's coercion reads false. The label row carries the count (`3 of 6 held`), `VisualStrings` gaining `matrixHeld`; Every tick is a tab stop and Space toggles it, as in any checkbox group; Tab reaches a held member's columns before the next tick, and the arrows walk nothing. `ui.compact` sets the members abreast at the count the section's track ladder gives the width, each held member's columns unfolding inside its track; the field itself never packs beside a neighbour. A quill declaring a matrix drew a text input over the namespace until now.

**A landing resolves the whole path.** `setCaret` and `focusField` read every step past the field against the schema — an index under a declared array, a key under a declared object, variant or matrix — and walk the mounted tree rung by rung, opening each row on the way, so a preview click on `main.appendices[0].entries[1].label` opens the appendix, opens the entry and places the caret, where it landed on the whole field and opened nothing; `main.contact.email` lands on the email cell where it reported `target-unknown`. The arrival wash blooms the innermost row the address named. A step the schema does not declare is still `target-unknown`.

**A diagnostic draws at the nearest cell the tree holds.** A routed diagnostic walks down from its field to the cell its path names: a property's draws under that property's control rather than under the whole subform, a nested row's under the row's head while it is collapsed and under the cell once it is open, a matrix member's under the member. Nothing a walk cannot place is lost; it draws at the foot of the last container that held it.

**Every `--_qm-*` rung a script reads is read off `[data-qm-root]`.** The derivation declares them there and nowhere else, so a descendant's value is the root's inherited: asking the landed element was asking an arbitrary node what the surface is set to. The arrival wash's dwell, the reorder trip's duration and curve, and the collapse hold's beat all resolve at the root now (`core/rungs.ts`). **A consumer overriding a private rung on a descendant loses that override** — a `--_qm-*` name was never a dial, the surface being the `--qm-*` scale THEMING.md documents, but one set on a descendant used to take effect where the script read it. An override on the root, or on any ancestor of it, is unchanged. The read is also what it cost: under jsdom `getComputedStyle` compounds with nesting depth, so a suite landing deep in a surface stopped paying that depth on every read.

## v0.11.0 - 2026-09-16

**The `@quillmark/wasm` peer floor is `>=0.113.0-0`, where the five content vocabularies close.** A line `kind`, a container, a mark `type`, an island `type` and an island's `loss` admit their built-ins and nothing else: a name outside one is refused wherever content is decoded, and a stored row carrying one stops opening. No first-party writer ever produced another name, so the rows this reaches are the ones a host authored one into through `overwrite`, `applyChange` or a card body — find and respell them while a 0.112 build can still open them. What this package sheds with the open sets is the tier that carried them across an edit: the inert `unknown` mark, the paragraph's `unknown` line-kind attribute and the `unknown_container` node leave the PM schema, with the `data-qm-unknown-*` names they crossed the clipboard under. An island type the content model does not name is not an island on a paste either, and a `loss` outside its set reads as the weakest class. A body copied from a page still running a carrier pastes as its text, which is what a paste rule keeps of markup it does not know.

**Shift-Enter opens a line break in a body.** The `hard_break` was the whole way through the codec with no key that minted it — the gesture reached the shape only through the browser's own `<br>`, which this schema's `parseDOM` happens to read back, so what a press did was the host's to decide. It is a link of the body's chain now: inside a fence it is the newline Enter takes, the same command under both keys, and in a heading, or over any selection that is not a text range, the key is claimed and does nothing, declining being what hands it to the browser. The break carries no marks, matching what `decode` mints, and the caret keeps them, so a bold run reads across the line it wrapped at. The two surfaces that are one line by construction claim it beside the Enter each already owns: a `richtext(inline)` leaf and a table cell.

**A `hard_break` is not a thing a heading holds.** A heading is a block of one line — the store clears a continuation after one, and markdown has no syntax for a break inside a heading — so the schema declares the node out of it and every door inherits the rule: a `<br>` inside an `<h1>` parses away, retyping a broken paragraph to a heading drops the break, and a `\n` joined into a heading becomes the space the leaf's own DOM was already drawing. A paragraph is unchanged.

**A container's zero `instance` is absent, not spelled.** Canonical content has one byte form, so a read omits the key where the value is the zero it defaults to, and a host reading `container.instance` off a `Content` finds `undefined` where it found `0`. Absent and `0` mean one thing at every reader: this package's projection omits the key too, which is what keeps a list or a quote edit from reading as a line-metadata change on every keystroke.

**A url reaching the model from outside it is stored percent-encoded.** CommonMark admits no line ending in a link destination, so the authored lane refuses one at `MarkOp.add`, at an `image` island op and at `overwrite` alike — and a leaf whose two commit lanes both throw stops persisting for the session, since the PM doc still holds the mark on the next keystroke. A `\r` or `\n` in a pasted `href`, in a pasted image island's `url` and in the link prompt's own value becomes `%0D` / `%0A`, which is what `toMarkdown` writes for one anyway. A url carrying neither is untouched.

**`PreviewStrings` loses `unsupported`.** Canvas paint is no longer a capability a backend has or lacks: every backend paints, the boundary's `Engine.supportsCanvas` and `LiveSession.supportsCanvas` are gone, and a counted page is the whole condition — `paint` and `pageSize` refuse only a page the count excludes. The message states are `renderFailed` and `noPages`; a consumer wording `unsupported` is passing a key the type no longer declares, for a state nothing reaches. A raster the backend cannot allocate is refused rather than attempted, so a `setDensityZoom` of zero, a negative or a non-finite number now surfaces `renderFailed` where it drew a blank page.

**Every member of the content vocabulary spells its payload in `attrs`.** A built-in put its payload in named siblings and an unknown in one opaque bag, so which spelling a document used depended on whether the build that wrote it knew the name. One bag: `heading`'s `level`, `code`'s `lang`, a `link`'s `url`, an `anchor`'s `id` and a `list_item`'s `ordered`/`start`/`ordinal` all read one level down, with the envelope keys (`kind`/`type`/`container`, `containers`, `continues`, `start`/`end`, `instance`) left as siblings. Nothing a host holds moves: stored documents need no migration, the decoder reading the sibling spelling wherever the bag is absent, and this package's whole surface — the leaf, the mark ops it lowers, the anchors it hands back — takes and returns what it did. A host reading a `Content` off `getContent` reads its payloads under `attrs`, and the authored lane throws on the sibling spelling rather than landing it somewhere it did not aim. The mark diff drops the case it kept for links: coverage sets key on the `(type, attrs)` pair the wire carries, which is the seam's own tie-break.

**`mapMarks` answers where a bundle leaves a field's marks.** Every text-moving channel of a `ChangeBundle` rebases the marks already in the field by one assoc rule, and the mark diff needed that answer to decide which `markOps` to emit — so it carried a copy of the rule, and the copy drifted. It asks now: `mapMarks(oldRt, bundle)` names the marks the field will hold, `markOps` are the difference from that, and the pre-edit anchor set is read off the same answer rather than passed in beside it. The rebase is the store's to define at every position, including an insertion at a zero-width mark, which is where the copy was wrong.

**An anchor inside a table cell holds its position against text typed at it.** A cell edit rebased its held anchors a character to the right where the same gesture in a field left them put, so which side of your own typing a comment thread landed on depended on whether it sat in a table. Both lanes take the store's rule now.

**A held `scrollToField` survives the recompile it was held over.** A hop asked while the pane had no box is replayed once it has one, and a page-count change rebuilds the bridge that was holding it — so a caller told the hop had landed watched it be dropped. The held trip is the controller's now and threaded into the bridge, which is what makes a rebuild inherit it.

**A click two pixels off the ink lands.** A glyph's hit box is its line's ink by that glyph's own advance, so the boxes along a line abut and the leading between two lines is inside the paragraph and on no glyph: the reference quill's body sets 9.3pt of ink on a 16.1pt pitch, and the rest of that column answered a click with nothing the reader could see the reason for. Both point queries take a tolerance at the pin and answer with the nearest ink inside it. It is the pointer's imprecision rather than the document's, so it is a fixed size on the screen converted per click at the scale the slot is drawn at — the same two pixels are 3.1pt at the split's own threshold and 1.5pt on a pane twice that wide, a narrow pane being where a line is hardest to hit. What stays dead is whatever a wide pane leaves of the leading, and the whole of a line past its last glyph, both being a line box's to close.

**`VisualStrings` gains `bodyLabel`.** The card body's accessible name reads off the strings, as every other name in this layer does. `VisualStringsInput` is a partial over the defaults, so a host adding nothing is unaffected and one translating the surface has a key to translate.

**A leaf ghosts the default its field declares.** `ProseField` takes a placeholder that nothing passed it, so a body's default text ghosted on every leaf but a richtext or plaintext one, and a date property inside an object dropped its ghosted default where its sibling scalar kinds kept theirs. `ObjectField`'s keyboard landing skips the label row, which took focus to the hint button ahead of the control it describes wherever the property carried a description.

**A `plaintext` field declared `inline: true` mounts as the one-line leaf it asked for.** The boundary served `inline` for richtext alone and now serves it at every type, so such a field takes the inline leaf and `packable` accepts the `ui.compact` beside it: a field that spanned its row packs into a cell wherever its neighbours pack too. Nothing in this package changed to meet it — it reads `inline` off the schema and always did — but a host laying out a quill that declares the pair sees the rows it declared.

## v0.10.1 - 2026-08-26

**The editor takes the width its host gives it, and asks for no more.** A table island scrolls its own columns and caps at the leaf, but a percentage cap is no cap while an ancestor is being sized to what it holds — so the table's full width travelled out of the leaf, out of the card and out of the surface. A host standing the mount in a column that floors at its content (a flex or grid track with no minimum of its own) widened by the whole table, and the pane beside it left the screen. The surface contains its inline size, so nothing a leaf holds reaches past the mount; the island contains its own, so the cap it draws is true wherever it lands. Neither box moves: a narrow table shrinks to its columns and a wide one scrolls inside the leaf. [THEMING](THEMING.md) §"Drop it in" states the guarantee where a host laying its own tracks reads it, and the preset's hosts, flooring nothing at their content, never saw the fault.

## v0.10.0 - 2026-08-26

**The `@quillmark/wasm` peer floor is `>=0.110.0-0`, where the seam spells every container's `instance`.** The discriminator that tells one container from an adjacent sibling of identical shape was a writer's obligation no checker asked for; it is required on `ContentContainer`, `ContentContainerInput` is gone, and `LineOp.setContainers` takes the one shape. The projection spells the field on every container it mints rather than only where it is non-zero, which is what the read type now asks for and what the store already canonicalized to; the fold reads it where it stood. Nothing about which runs weld moves: what a writer put side by side still survives the commit, and what the store holds still comes back as two.

**A document that renders validates.** `validate` conforms each value at the render floor's leniency before judging it, so a fatal `validation::*` means the document does not render. Two things move for a host reading the codes under a field: a value the floor adopts — a bare scalar where an `array` is declared, `"3"` for an `integer` — raises nothing where it raised `validation::type_mismatch`, and a bare scalar the floor stringifies into an `enum` field is domain-checked on that string, so a spelling outside `values:` raises `validation::enum_violation` where it was silent. One refused element no longer mistypes its siblings: judging runs per node, so `[true, "abc"]` under `integer` items is one mismatch, at index 1. `formatDiagnostic` words the same three validation codes.

**The slash menu offers no divider.** A rule holds no content, so the row was reachable only from an empty block — where it landed a construct the caret then had to step past, in a menu whose every other name fills the block the writer is already in. `---` at the head of a block is the door it keeps (`codec/inputrules.ts`), and it draws what it mints.

**A preview click into an array element washes that row, and not the list around it.** The arrival wash answers "here" for a click made in the other pane, and a landing on `main.keywords[0]` bloomed every row the field holds — the field, where the click had named one row. The element lane hands the row it took back with the landing, so the wash carries the address's own granularity; an `object[]` row is washed whole, head and open subform together, being what the address named. A landing on the field itself, and one naming a row the document has since dropped, wash the list as before.

## v0.9.0 - 2026-08-24

**The `@quillmark/wasm` peer floor is `>=0.109.0-0`, where two adjacent containers of one shape are two.** Container identity is the container path plus contiguity, and the path carried nothing to tell one instance of a shape from the next: `[Quote], [Quote]` read as a single two-paragraph quote, and two one-item lists as a single item whose second line came back an unnumbered continuation. `ContentContainer.instance` is the discriminator, and the codec owes both halves of it. The projection mints one, alternating against the sibling before it, so what a writer put side by side survives the commit; the fold keys on it, so what the store holds comes back as two. The boundary was an ordinal reset and is not: a run's `ordinal`s canonicalize gapless from 0, which is what restarts the second run's numbering once `instance` marks where it begins. The preview reads the same fact from the other side — two adjacent runs typeset as two, and a container inside a list item stops ending that list, so an item's quote or fence stays the item's.

## v0.8.0 - 2026-08-21

**The `@quillmark/wasm` peer floor is `>=0.108.3-0`, where a paragraph holding one bare Typst line marker renders.** `/`, `-`, `+`, `=` and `N.` fire on a space after them or on the line ending there, and the emitter's line-anchor guard tested only for the space — so the `/` that opens the slash menu reached the compile as a term list whose colon is missing, and the preview drew `expected colon` on that keystroke and cleared it on the next character typed. The codec was encoding the paragraph the writer typed and the engine was rendering what it was handed; the escape is the emitter's, and this tier owed the floor. Two more come with it. Text directly after inline code, bold or an image renders when it opens with `(` or `.name`, where Typst read it as arguments to the emitter's own `#raw(…)`/`#strong[…]`/`#image(…)`. And an empty mapping emits `key: {}` at every depth, so an emptied `$ext` namespace no longer leaves a bare `$ext:` that reads back as null — `patchEditorExt` removes a namespace it empties on its own account, not to stay out of that.

**A table draws one control at a time, and it is the one the pointer is on.** The band came up muted under a pointer anywhere on the island, so every grip and both add bars stood to answer a question the pointer had picked out none of. A grip or an add bar is drawn while the pointer is on that control, while a bar holds the focus, or while it is what a gesture is about — the selected line's grip, the lifted one; their boxes meet at no point, so what stands is the one line the pointer has picked out. What it costs is the band's own announcement: an add bar is found by reaching an edge rather than by hovering the middle. Every target is where it was, an invisible button being hit-tested like any other, so what changes is what a table looks like under a passing pointer rather than what it answers to.

**A section heading rides its vertical, one nesting step out from the fields it holds.** The chevron opening a heading stood on the column its fields start on, so the row that names a section began where the section's contents began and nothing in the figure said which held which. It opens at `--_qm-space` instead, the rung the header's own block padding already stands at — the whole air a heading keeps under the payload's top rule, which a rule cannot inset past, so it is the only inline inset that squares that corner.

**A payload rule is drawn on the edge of the box it faces, and the air is that box's own**, so each rule stands off the ink beside it by the inset that squares its corner: `--_qm-nest` for a field row, `--_qm-space` for a heading, each the rung that ink already stands off a vertical inline. Two headings closing the payload's two ends now stand the same distance off their rules, where the lower one stood three rungs against the upper one's one. Where the last section is open the box carries the longer rung as real padding, so its vertical ends on the rule at every frame of a fold rather than only at the two ends of one; where a reveal moved the accordion instead, nothing about it animates, the landing measuring its target one flush after asking.

**A card's edge stands a step tighter than the verticals inside it**, `--_qm-space-2` where they keep `--_qm-nest`: an edge that closes a block nests nothing under it, and the two rules it holds run that much further for the room. Everything the card draws moves with it, so what a field row or a heading keeps from the rules and the verticals beside it is unchanged. What a field row keeps from a rule is the rung of whichever stroke holds it — the card's own edge for the ungrouped block, the nesting rung for a section's fields — so the corner it closes reads square at either.

**The verticals carry half a step more width than the strokes that close a block or rank two**, `--_qm-vertical-width` at 1.5px against the hairline everything else reads: a section's, a subform's and a blockquote's alike. Depth is what a vertical states and the one thing a dense card asks a reader to find, where an edge that closes and a rule that ranks are read from the block they bound.

**A headerless card keeps a rung of its own above its payload** rather than standing as the rule its first section's vertical would run to. The tangent corner costs more than it pays there: a card opening on air reads as an island, and one whose first heading tucks under its own edge reads as a lid.

**A field row stands the longer rung off whatever follows it**, the next section's heading as well as the rule closing the payload. An open section's vertical caps in air rather than in margin handed straight back, so the boundary under it is `--_qm-nest` where it was two thirds of one, and a field row ends the same distance from the heading below it as from a rule or the card's own edge.

**A headerless card's edge is the stroke its payload's first section faces**, where nothing stands between the two. The card insets nothing there and the box facing it carries the rung, the way a payload rule's does: a heading tucks under the edge at `--_qm-space` with its vertical running to it, and a field row stands the whole `--_qm-nest` below rather than that and the section's own cap besides. A card that opens on its body keeps the inset, prose being neither.

**A disclosure row stands off the next by the two headers' own block padding and nothing else.** The accordion spent a rung of gap between its sections besides, calibrated as the distance the fields keep between their rows — a label over a well, which reads as a float between two lines of text — so a run of shut headings read as separate items rather than as the list of sections it is. The rows tile now, and their tap targets with them. A section's vertical caps its free end at `--_qm-space`, the rung a subform's own vertical already caps at, so the stroke ends where it did against the heading below it and the two figures cap alike.

## v0.7.3 - 2026-08-20

## v0.7.2 - 2026-08-20

## v0.7.1 - 2026-08-19

**A subform's content cell is a leaf, not a line pointing elsewhere.** An `object`'s `plaintext`/`richtext` property and a variant's content cell each mounted a placeholder saying to edit the field from the source view — so the four CUI cells of a memo were drawn, named, obliged and unfillable. Both mount the by-value prose leaf an array element already mounts, reading through `reader.getContentAt` at the codec the cell's own type declares and resting back at it, the container committing whole per edit as it does for every other property. It reaches the third subform too: a content cell of an `object` element's open row reads at `[k, "note"]`. `nestedUnsupported` narrows to what it always described — an `array` or `object` property, whose own figure would nest a field past the depth the subform draws. A cell's label reaches its leaf: `for` cannot name a `contenteditable`, so the association runs the other way and the click comes back through the leaf's own focus, which is also what a subform's `focus()` lands on when the first property is prose. Anchors inside a cell are dropped on the container's value write, and a block `richtext` cell is held to one textblock — the trade an array element already takes.

**The `@quillmark/wasm` peer floor is `>=0.108.1-0`**, where `getContentAt` walks a variant's key. It walked `items` and `properties` alone and answered `edit::field_not_content` naming the `enum` above the cell, so a variant's content cell had no read at its codec and nothing could mount an editor over it. The walk unions the worlds, so a cell of a world that is not live reads absent rather than raising.

**A card's payload is closed at both ends, and its verticals meet the rules at a square corner.** The rule under the card title is back, so the payload is ranked against the title above it as it already was against the body below it; `main` is headerless and draws neither. Everything a section holds now stands off its vertical by one rung, `--_qm-nest`: the chevron opening a heading takes the nesting step its fields take, where it stood at the tighter rung before, so a heading sits on the column its fields sit on. The stroke caps at that same rung at both ends and both rules inset their edge by it, so a field stands the same distance off the rule beyond it as off the stroke beside it and each corner reads square rather than pinched at one axis. A section boundary keeps the three rungs it stood at, that reach being grown as padding and handed straight back as margin; one section is open at a time, so no two strokes are ever visible to meet in between.

## v0.7.0 - 2026-08-19

**A discrete hop outranks the follow.** `scrollToField` ends the follow it displaces, so a hop taken while a follow is live is no longer re-centred away at the next `refresh` — the hop has just moved the caret off screen, which is where the guard cannot save it. A hop that placed nothing moved nothing and takes no rank.

**The fold's clearance is bounded at both ends.** What a target keeps clear of each edge was its own height and nothing else, so a centred target needed a port three times its height to ever pass: a tall located rect or a short split track was re-centred by every keystroke, and a zero-height rect collapsed the term to bare intersection, scoring a caret flush against an edge as clear. The clearance is floored at a caret's height and capped at a third of the room the port has to spare, and a target taller than the port is clear while it covers the port — no scroll shows more of it. `clearOfTheFold` reads two vertical spans, so its arithmetic is driven directly rather than through layout.

**A preview pane with no box holds its trip rather than answering from one.** A pane the shell has hidden reports a 0×0 box, which is a pane with no answer and not a fold to be clear of: both trips are held there, and the last one held runs when the container has a box again, which its own `ResizeObserver` reports. The same transition no longer rasters — a 0-width tick holds the last real width instead of repainting every mounted page at the 1× raster.

**A caret walked into a table cell takes the scroller with it.** Every route into a cell lands through `focusCell`, which dispatches flagged and on the leaf's own line box. ProseMirror focuses with `preventScroll`, so a Tab past the right edge of a wide table typed where the scroller had not moved.

**A menu takes the root it portals into as its collision boundary.** The slash menu stops flipping into room the pane clips, and its highlight scroll stops reaching the pane the anchor is measured in; the kind menu and the enum listbox take theirs for the same reason.

**The card stack's post-mutation scroll waits out the reorder trip** that holds the slot at its pre-move position, and coalesces on a ticket rather than a pending id: an insert and a move of one card inside one tick served the insert's `center` where the move asked for `nearest`.

**The workspace states its one column.** An implicit grid track is `auto`, and a `.qm-split` under one contributes its items' max-content through its `fr` tracks, so the shell took the width of the widest surface mounted in it rather than the viewport's — every band that wide, and the second pane past the edge. A host holding its content to a maximum never saw it; one spending the whole screen sees it on the first surface it mounts.

**A press on a section header keeps that header in the fold.** Closing one section as another opens moves every box under the one it closed — including, where a long section stands above a short one, the header just pressed, carried off the top of the fold and out from under the pointer still resting on it. The press now takes the trip every landing here takes, the minimum to the nearest edge: a header the collapse never carries out of view costs no scroll, and one it would rides up and parks at the fold's edge with the section it opened unfolding into the screen below. Both panels keep their animation, the trip being taken per frame over the motion rung rather than computed once. The platform answers none of it: scroll anchoring picks its anchor off the layout, and what fills the viewport as a section collapses is that section's own content, whose top never moves. An array's object rows take the same hold, one open row at a time being the same shape one rung in.

**Nesting in the editor is a ladder of verticals, not a rule across the block.** The metadata bracket's top rule is gone and the subform's band with it; the rule closing the payload stays, that being the one boundary a horizontal is right for — it ranks a card's fields against its body rather than saying what sits inside what. What states depth now is one stroke at up to three positions: the card's own edge, an open section's vertical one rung in, and a subform's one rung further, each standing its content off itself by that same rung — so how deep a field sits is a distance repeated rather than a line to be ranked against. A rule across a block says these fields are one thing and what follows is another, which is what a card's body needed said and never what a nested property did; the rung is `--_qm-nest`, and the card's inline inset is the first step of it.

Every accent caps at `--_qm-space` on both ends, so a vertical stands clear of its first label and its last control by the same distance rather than hanging crooked; an open section's two ends are that one rung stated by the two boxes that own those edges — its header's padding above, its panel's below. And where two sections meet the distance is three of that rung — a cap, the gap, a cap — the same whether either side is an accordion group or the ungrouped block, which is the rung the fields inside a section already keep between their rows.

An accordion group draws the vertical open and a subform draws it wherever it mounts, while fields declaring no `ui.group` draw none and stay on the card's own column — a stroke marks a block a reader can name, and the ungrouped ones are the card's own at the rank its body is at. The `edges` distinction a subform took — a band at field level, a closing rule under a control — chose between horizontals and retires with them. A subform's cells no longer share column edges with the fields above them — the inset is the nesting — and still step with them, `--cols` inheriting as before.

## v0.6.0 - 2026-08-18

**The slash menu carries the block shapes.** `heading`, `list`, `numbered-list`, `quote`, `code` and `divider` join `table`, which is what the menu was. The one-door rule they displace was about a construct having two implementations, and these have one: every block shorthand and every pick now runs the same command (`codec/blocks.ts`), a shorthand under a regexp and a pick under a name. So the second door costs a row, and a writer who has never typed `## ` has a route to a heading, a list, a quote, a rule and a code block — which, with no toolbar and a format popover that carries marks over a non-empty selection only, they had nowhere.

A shorthand is anchored to the head of a textblock, so a pick does what the shorthand would have done there, the trigger run consumed first, and **a name is offered only where its command would run** — the menu asks each command rather than restating its guards. The lists are absent at an item's head, where `- ` declines and Tab owns the nesting; the divider off a block with text in it, holding no content to retype into; and a caret mid-paragraph is offered the island alone, which inserts a block after it where the rest turn the one the caret is in. `heading` is level 1, the level `# ` counts to.

The query completes on a prefix of the name **or of any of its words**, so `/list` offers both lists. Over one command a prefix decided nothing; over a two-word name it decides whether the noun a writer has reaches the row at all. The vocabulary's order survives every keystroke, as before.

**The `@quillmark/wasm` peer floor is `>=0.108.0-0`, where a schema address takes every step the schema admits and a container carries ink of its own.** A plate reading a property of a declared container regions on the property (`main.contact.email` where it regioned as `main.contact`), a typed table's row cell on the cell (`main.refs[0].org` where it regioned as `main.refs`), and a whole-array read or a single-assignment `let` alias mints an address that minted none at all. **An address's boxes are now `fieldBoxes`'s union, else every `regions()` rect at or under it**: the descendant rung was a fallback, and an array carrying a region of its own carries it for the ink the plate composes _around_ its rows — the separator between them, a heading over them — so a scroll that took the rung alone landed on that separator and now takes the rows with it. `elementAddrForFieldPath` takes an index terminal only, so a property path declines there and lands its field through `nearestAddrForFieldPath`, which is the address a commit can name. `fieldAt` may name a container where `positionAt` names the element inside it, at the edge the two placements share; the click ladder reads `positionAt` first, so what a click lands on is unchanged.

**An `enum` declaring `variants:` draws the world it selects.** The field rests as a container, `{value: <member>, …that member's fields}`, and draws as the discriminant's select with that member's cells beneath it — the object subform, unchanged, over the same container the field commits by value. The cells a world brings into play appear and retire with the pick, so the schema's one cross-field shape reaches the surface as the thing it means: a cell with no `default:` reads _required in this world_, obliged on the document that selected it and silent on every other.

The drawn world is the one the document renders as: the authored discriminant, or the ghosted `default:`'s member while unset — a defaulted world whose cells were hidden would print answers the form never asked for. A flip keeps the other worlds' answers and so does clearing, which takes the discriminant cell alone; the boundary carries a stranded answer and warns rather than dropping it, so flipping to compare and flipping back costs nothing. A container left holding nothing is an unset field and removes. A stranded answer is held but undrawn: `validation::out_of_variant` is a warning, and the inline lane carries errors only.

**An obliged property carries the required `*` inside a subform.** `validate` anchors obligation per leaf, so a cell inside an object is obliged in its own right and warns as one; the label said nothing, and now states the same axis the field label does. Decorative at that rung — a property label names nothing, so the word rides the control's own accessible name.

**The required `*` is `default:`'s absence and nothing else.** `must_fill:` is retired upstream — declaring it is a load error, and `QuillFieldSchema` no longer carries the key — so the two axes the label used to read collapse to one: a field ghosts a default or asks for an answer, never both. A typed dictionary is exempt at its own rung, a namespace declaring no `default:` at all: reading one off the container would mark every subform required, and the obligation is the leaves' anyway, where the subform's own labels already state it.

**A container's provenance is its cells'.** An absent container descends rather than terminating, so a property's `default:` is reached whether or not anything above it is authored, and `resolve` reports the strongest rung that contributed — `authored` where the document wrote any of it, else `default` where a cell below resolved to one, else the floor. The ghost channel is unmoved: an object-shaped value renders no placeholder at any rung, so what moves is the provenance a host reads off `resolve`.

**No markdown or HTML crosses the clipboard.** The table island's clipboard door is gone in both directions. A `<table>` pasted into a body or into a cell no longer becomes an island: what a paste gets is ProseMirror's own DOM parse against the schema, which for a table is its cells' text. `Mod-C` and `Mod-X` over a held rectangle no longer write one, a grip selection having no copy of its own. Markdown reaches a field by import — Quillmark's conversion to a DTO, or the source editor — which is a whole document with its anchors rather than a fragment that has to be rebased onto one. What ProseMirror does itself is untouched: a paste still carries lists, headings and marks, and `Mod-C` over a selected island still takes the island.

**A preview click on an array element lands the caret it resolved.** The compile answers an element at full precision — `main.keywords[0]` at a cluster-exact USV offset, `plaintext` rows included, both riding the same lowering — and the landing dropped it: the element lane carried a focus and no place, so the row was right and the caret was a guess, at 0 in a `richtext[]` row. `FieldControl.focusElement(index, pos?)` carries the offset down, and `ProseArrayElement.setCaret` spends it the way a `createField` leaf does, over the view the row owns. Nothing reported an error before, which is the shape of the defect: the landing resolved, so there was nothing to report.

What a place means stays the row control's. A JSON `object[]` row takes the bare focus it took before, an offset being a position in rendered content that a textarea has no coordinate to spend. An absent `pos` is the placement rung on this lane exactly as on `Landing`, so a `'segment'` hit lands the row and places nothing; an offset past the row's current value clamps to its end, and an index past the live list still falls back to the field's own landing.

**An error anchored deeper than a commit address draws at the nearest field that holds it.** `validate` walks into object properties and array elements and anchors per leaf, so a coercion failure inside a subform arrives as `main.contact.listed` and one inside a repeater as `main.revisions[0].pages` — paths `Addr` cannot name. Routing dropped them by shape, which since the inline lane went errors-only was the only thing standing between such an error and the user: a document loaded with a bad nested value drew nothing anywhere. Each now routes to the field it hangs off, which is the field whose subform or repeater draws that leaf, and the message names the leaf. Only a path with no addressable prefix drops, which is a config-space or malformed anchor and never a document one. A commit made from the surface is unaffected: an object and an array both commit whole at their field, so a refusal was always keyed at the call site.

## v0.5.1 - 2026-08-14

The inline lane draws errors only. Warnings — obligation, a `!must_fill` marker, a render note a host re-feeds as the `diagnostics` prop — stay a read of `quill.validate(doc)` and `session.warnings`. The warning hue is not a dial: a diagnostic is `--qm-danger`, and the preset's phase line has one failure face (`.qm-status-error`).

## v0.5.0 - 2026-08-14

**The obligation warning is off the inline lane.** `quill.validate(doc)` raises `validation::must_fill` per obliged cell a document leaves unanswered, and the label's `*` states that already — same schema, same cells, and it states it whether or not the cell has been answered. Under every required field of a fresh seed the pair read as one claim printed twice, which is what a consumer's first mount is made of. The surface now withholds it from the boundary's validation lane; the `*` is the whole of what it says about obligation. Nothing is suppressed at the source, so a host reading completeness still reads `quill.validate(doc)`, and a consumer's own `diagnostics` prop passes whole — what a host hands in, it asked to see.

**The `@quillmark/wasm` peer floor is `>=0.105.0-0`, where every enum carries the engine's blank and `must_fill:` is an axis of its own.** An enum's accepted domain is `values ∪ blank`: `""` is the field's spelling of explicitly-nothing, supplied by the engine, and a quill declaring one among its `values:` no longer loads. The editor mints none — its unset sentinel clears the field, and an unset field re-reads the `default:` at every render where a stored blank is a value that outlives the schema's answer. A document arriving with one draws as the em dash on the closed control, unghosted, and marks no row in the list.

The required `*` reads the schema's `must_fill`, which derives from a missing `default:` only where the quill declares no obligation of its own. A defaulted field the quill obliges now carries a `*` over a ghosted default, the pair being independent axes where the label used to read one off the other, and a defaultless field declared `must_fill: false` carries neither. `validate` warns per obliged cell the document leaves unauthored as well as per `!must_fill` marker, so a document built programmatically, or simply left incomplete, draws a warning under each unanswered field where it drew none. Non-gating as before: the `*` states required-ness, the warning reports unmet-ness.

`FieldSource`'s third rung is `blank` where it was `zero`, which `tsc` reports at any call site naming it.

**A `plaintext` array element is a prose row, like the field of that type.** `reader.getContentAt(addr, [k])` decodes an element at the codec its `items` type names, so what an element rests as — the content object, a `plaintext` literal, the authored string a transport door left — stops being the row's business. The row no longer lowers a string itself, and the `plaintext` element's text input, which existed only because that read did not, is gone: the element mounts the mark-free schema the scalar field mounts, so an asterisk typed into one is a character rather than emphasis. The write lane is unmoved — an element has no op address, the array still commits whole, and the typed writer rests the row's `Content` back as the element's literal string.

**A landing in a prose leaf reveals itself, where only a form control did.** A preview click on a region belonging to a `richtext` field or a body placed the caret and scrolled nothing: PM focuses with `preventScroll` and the landing's dispatch carried no `scrollIntoView` flag, so a caret an arrow key would have revealed was left off screen by the click that placed it — a body was where it showed, but every prose field answered the same way, while the input beside it took the browser's own focus scroll. The dispatch is flagged now, and the placement rung — a `'segment'` hit, a field the plate places without tracking its content — reveals the leaf's box the way a control reveals its own. An array of `richtext` elements reveals like the array of `string` beside it.

The trip is the minimum and stops a line clear of the fold, never a centring: a landing's commonest target is the leaf already focused. That clearance is the leaf's own line box (`scrollThreshold` / `scrollMargin`), replacing PM's 5px, so typing near the bottom of a leaf keeps a line of room for the line about to be typed.

**A focus into a leaf with no caret to report ends the preview's follow.** The followed place was written by `onCaretMove` alone and cleared by nothing, and `refresh` re-asserts it on every recompile, so a click into any control — a text input, a date field, an enum, an array row, the JSON row — left the pane being pulled back to the leaf the focus left, on each keystroke typed into the control. `preview.endFollow()` ends it, and the editor's `onActiveLeafChange` is the signal: `onActiveLeafChange={preview.endFollow}` is the second half of the bridge `onCaretMove={preview.focusPosition}` opens, and a host wiring only the first keeps the sticky slot. A prose leaf restarts the follow with its own next caret, which the editor guarantees by clearing its caret memo on the same arrival: a leaf returned to at the offset it left reports again rather than being swallowed. `setCaret` focuses before it places the caret, holding the arrival-then-caret order a click already has.

## v0.4.3 - 2026-08-13

## v0.4.2 - 2026-08-13

## v0.4.1 - 2026-08-13

**A `plaintext` field no longer offers formatting.** Its leaf mounts a schema declaring no mark types, so the selection popover withholds itself over one — the way it never rises over the input a `string` field draws — `Mod-b`/`i`/`u` bind nothing, the markdown shorthands build no rule, and a paste lands as literal text. Formatting one was previously accepted by the commit and refused at render (`cannot coerce <plaintext> to type plaintext at <field>`), so an ordinary click broke the document with nothing on the write side able to catch it: a mark has to be unreachable rather than rejected. A value already carrying one opens as its text and drops the mark on its next commit, so a document an earlier build marked heals by being edited.

## v0.4.0 - 2026-08-13

**The `@quillmark/wasm` peer floor is `>=0.104.0-0`, where an array element's address is bracketed.** `FieldRegion.field` and `ContentHit.field` spell an element `main.keywords[0]` where 0.103 spelled it `main.keywords.0`, which is the spelling `Diagnostic.path` and `formatDocPath` already used: one address for one place, joining on string equality. Both hooks are typed `string`, so nothing upstream reports this — a consumer matching an address's children by prefix needs the `[` opener beside the `.`, and any heuristic reading a trailing all-digit field name as a lost index is dead.

The two places this package read one move with it. The preview's box fallback matches both opening characters, so a declared array still reaches the rows it prints. `elementAddrForFieldPath` reads the index segment alone: it took either spelling because the boundary minted one and formatted the other, and there is no longer a second spelling to bridge.

`enum:` on `type: string` is gone from `QuillFieldSchema`, upstream having retired the modifier: `type: enum` with `values:` is the one spelling of a finite string domain, and the schema echo re-emits every domain that way. A `string` field is a text control unconditionally. A quill still authored against the modifier now fails to parse at the boundary rather than reaching the editor.

**`# ` and `---` fire inside a list item**, where they stayed literal text. An input rule declines only where what it mints is unrepresentable or is a shape another gesture owns, never on how a quill renders it: `importMarkdown` produces `list_item > heading` from `- # title` and an item's own divider from `---` under one, so a rule refusing either refuses to author a shape a document arrives carrying. `- ` / `1. ` still decline at the head of an item that already exists, where Tab owns the nesting, and still retype a heading they wrap into a paragraph — `# ` inside the item is the gesture that mints a heading there.

## v0.3.1 - 2026-08-11

The preview's field-box overlay is gone, and with it the correlation bloom: a caret move or a `scrollToField` washed the address's boxes over the rendered page, which is ink on the surface a user proofs against, driven by a signal that fires per keystroke. Nothing replaces it — correlating the two panes on the page is unbuilt. `PreviewOptions.overlays` and the `<Preview overlays>` prop are removed, as are the `.qm-field-box` elements and their `data-qm-field` attribute; a consumer drawing its own overlay targets `.qm-page` and `data-page` as before. The scroll commands are unaffected: they measure a throwaway marker and never read a box. The editor's own arrival wash stays, so a landing on a leaf still blooms inside it.

## v0.3.0 - 2026-08-11

## v0.2.0 - 2026-08-09

**The `@quillmark/wasm` peer floor is `>=0.103.0-0`**, where the init gate is the only door to the classes. `Quill`, `Document`, `importMarkdown`, `exportMarkdown`, `rebase`, `mapPos`, `parseDocPath` and `formatDocPath` are not static exports of the artifact; `init()` resolves to them, so `const { Quill, Document } = await init()` is what a host writes in place of the value import beside it. `Engine`, `MAIN_CARD_ADDR`, `isQuillmarkError` and the open-set guards are unchanged, as are the `Quill` / `Document` **type** exports, so an annotation and an `import type` compile untouched.

`init` from `/core` hands that surface straight back and latches it for the verbs here that cannot await one: `fieldPathForAddr` and `addrForFieldPath` on the public API, and the codec inside a ProseMirror transaction. Reaching one before the gate resolves throws naming the fix rather than reading `undefined` off the artifact. A host awaits `init()` where it already did, at each entry point that needs a class.

## v0.1.1 - 2026-08-08

The package claims `sideEffects: true`, so a consumer's bundler keeps the stylesheets its modules import for effect. Under the previous `["**/*.css"]` every module the globs missed was prunable, and Rollup dropped all four sheet-carrying edges. With `core/theme.css` gone every `--_qm-*` rung was undefined, so every declaration reading one was invalid at computed-value time and dropped: controls with no border, no background and no padding, under chrome that read as intact. `codec/prose.css` and ProseMirror's own two sheets went the same way, taking the prose reset and the structural rules a view needs to render. A bundled consumer now takes the surfaces whole; an unbundled one was never affected.

## v0.1.0 - 2026-08-08

First published version. The surfaces over a `@quillmark/wasm` session ship under three subpaths: `/core` (the `DocPath`/`Place` address vocabulary, the `EditorError` channel, `init`), `/preview` (`createPreview` + `<Preview>`), `/visual` (`<VisualEditor>` and the codec's `createField` leaf). `svelte@^5` and `@quillmark/wasm` are peers: the consumer owns the session and the handles cross untouched. Pre-1.0, so a minor is where a break lands.

Reading a document's canonical markdown is `doc.toMarkdown()` on the `@quillmark/wasm` handle, so no subpath wraps it: a read-only mirror is that call in a `<pre>`, which the README shows and the playground's debug drawer works out in full.

A fourth subpath is CSS: `/preset` is the endorsed look for the page around a surface, opt-in and never side-effect imported. Each surface owns its own column (the gutter, the tone, the preview's desk) and `class="qm-pane"` makes the editor a scroll container with a tail, so a bare `<div>` is a mounting site and nothing is owed before the surface looks right.

The `@quillmark/wasm` peer floor is `>=0.102.0-0`: `init` returns the instantiation promise the lifecycle memoizes rather than installing a panic hook, and a content field comes to rest through `doc.overwrite`, which 0.101 spells `install`. The prose leaf reads its corpus through `reader.getContent`, which decodes a content field by its declared type: a `plaintext` field keeps the markdown characters its author typed, on a document built through either door.

A table island is edited in place. A `table` island rendered as the literal `[table]` and had no way in; it is now a NodeView holding one nested inline-schema prose leaf per cell. Cell text and marks keep the cell-local coordinate space the boundary declares, an identity anchor inside a cell is preserved and rebased rather than dropped, and every edit lowers through the island channel, so the field's anchors survive a keystroke in a cell. Tab traverses cells and appends a row past the last; Enter is the next row, which is the only thing a cell with no line concept can mean.

Its chrome is two `+` strips (one per growing edge) and one handle per body row and column, each raising that line's menu: insert either side, delete, and for a column the four alignments — the one table capability the content round-trips and nothing in the editor could reach. The count does not grow with the rectangle. Rows and columns hold entry order and offer no reorder, matching the rule array fields already state.

The island's wording joins the `strings` set (`tableAddRow`, `tableInsertColumnLeft`, `tableAlignCenter`, …), and `createField` takes an `onIslandMenu` channel the chrome draws that menu through.

The insert surface's keyboard door: `/` at a word boundary raises a filtered menu of block constructs over the caret — a table, the three headings, both lists, a quote, a code block, a divider — and a pick consumes exactly the trigger run in one commit. The trigger is gated on the leaf's schema (a constrained inline or plaintext leaf has none) and on the word boundary, so `and/or` and a URL stay prose; ↑/↓/Enter/Escape belong to the leaf's keymap, so the caret never leaves the text the insert is measured against. A table pick mints the next positional island id and lands the caret in the first cell.

The menu's wording joins the `strings` set (`slashTable`, `slashBulletList`, …), and each label is its own search key, so a translated menu filters in the language it displays. The selection popover no longer raises over a node selection, which has no text to format.

An island edit commits as ops rather than an install. A table's cells and an image's url live in the island entry, not in the content text, so an edit to one produced no delta and no ops at all and never reached the store. It now lowers through the `islandOps` channel: a changed payload is `set`, a slot the text splice may not carry is `insert`, and a deleted island rides the delta that drops its slot. Every identity anchor in the field survives an island edit, and an island's `loss` class is carried by the projection instead of restamped `lossless` on every write.

The preview's follow-the-caret scroll moves the pane only when the caret has left the fold, and moves its own scrollport when it does. `focusPosition` is the continuous hop (one call per keystroke and per arrow key), so centring on every call took the pane back from the user on all of them, and re-centred a preview click on a point that click already had on screen; the change-guard now mirrors the correlation bloom's. `scrollToField` stays unguarded: a discrete "show me this field" centres every time.

The scroll is written as `container.scrollTop` rather than `scrollIntoView`, which walks every scrollable ancestor: a host whose document scrolls had the whole page dragged to the preview by a keystroke in the editor, taking the editor off screen.

`refresh` re-locates the last followed caret. `session.locate` answers against the last compiled layout while a consumer debounces `update`, so a caret typed past that layout is off-content for the whole burst and the pane sits still until some later caret event asks again.

`onCaretMove` reports a place rather than a transaction. A leaf dispatches one caret signal per transaction and a transaction need not have moved the caret to exist, so a repeat of the place last reported no longer reaches a consumer; the memo spans leaves, so a place left and returned to still reports twice.

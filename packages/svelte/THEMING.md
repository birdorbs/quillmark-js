# Theming

How the components of `@quillmark/svelte` look, and how to make them look like your app. Stop at the first depth that is enough:

| Depth             | You write                   | You get                                                        |
| ----------------- | --------------------------- | -------------------------------------------------------------- |
| **Drop it in**    | nothing                     | a neutral editor and preview that look right in a bare `<div>` |
| **Make it yours** | a few CSS custom properties | both, in your colours, type and spacing                        |
| **Match ours**    | one CSS import              | the page around them too, drawn as Quillmark App draws it      |

Changes other than looks are in the [README §Customizing](README.md#customizing).

## Drop it in

```svelte
<VisualEditor {doc} {quill} />
```

There is nothing to import: each component brings its own stylesheet, and paints its own page, margins included. It takes the width you give it.

- **In a pane of fixed height**, add `class="qm-pane"`. The editor then scrolls inside the pane and leaves room after the last card. Without it the editor grows and your page scrolls. The preview always scrolls.
- **With a bar over the foot of the pane**, set `scroll-padding-block-end` on the same element to the bar's height, so the caret stays above it. If the bar is taller than `40vh`, set `--qm-tail` to its height as well, so the last card can scroll clear.
- **To place or size a component**, use its `class` prop, or the class its root always has: `.qm-editor`, `.qm-preview`, and `.qm-fill` beside `.qm-preview` on a `<Fill>`.

## Make it yours

Set any of the `--qm-*` properties on an ancestor of the component. Every colour, size and gap inside is derived from them:

```css
.my-editor {
	--qm-bg: #fff;
	--qm-fg: #10233b;
	--qm-accent: #6d28d9;
	--qm-font: 'Inter', system-ui, sans-serif;
}
```

`--qm-bg` is the colour of a field, not of the page the fields stand on, which is derived a step darker. To make that page match yours, set a `background` on `.qm-editor`: a card's title takes it too, where it rides over the text scrolling under it. Give `--qm-bg` and `--qm-fg` real colours, never `transparent` or `inherit`: borders and muted text are mixed from them.

### The dials

Two values in the second column are the light and the dark default.

| Token                  | Default                                | What it sets                                                          |
| ---------------------- | -------------------------------------- | --------------------------------------------------------------------- |
| `--qm-bg`              | `#fff` / `#272729`                     | A field, and the paper of the preview                                 |
| `--qm-fg`              | `#1c1c1c` / `#d7dadc`                  | Text, labels and borders                                              |
| `--qm-accent`          | `#71717a` / `#a1a1aa`                  | Focus rings, active marks, and the preview's mark on the active field |
| `--qm-danger`          | `#9e1518` / `#f9786c`                  | Errors and the delete icon                                            |
| `--qm-review`          | `#4f46e5` / `#a5b4fc`                  | Proposed changes: the strike and the tint                             |
| `--qm-font`            | `ui-sans-serif, system-ui, sans-serif` | The editor's font, its controls included                              |
| `--qm-font-mono`       | `ui-monospace, monospace`              | Monospaced text                                                       |
| `--qm-font-size`       | `0.875rem`, `1rem` on a touch screen   | The size of a control, which the other sizes follow                   |
| `--qm-font-paper`      | `--qm-font`                            | The font of a card's body text                                        |
| `--qm-font-paper-size` | one step over `--qm-font-size`         | The size of a card's body text                                        |
| `--qm-radius`          | `8px`                                  | The corners of fields and popovers. What stands inside one takes half |
| `--qm-space`           | `0.25rem`                              | The unit every gap is a multiple of                                   |
| `--qm-tail`            | `40vh`                                 | The room after the last card in a `.qm-pane`                          |

A length needs a unit: `--qm-space: 4` falls back to the default.

### Your CSS beats ours

Every rule on `.qm-editor`, `.qm-preview` and `.qm-pane`, and on the controls inside, has zero specificity and sits in no cascade layer. So any selector of yours wins, without `!important`, and a reset in a layer, such as Tailwind's, cannot strip the controls. A blanket reset outside a layer (`* { padding: 0 }`) does reach them, so put yours in one.

### The surface follows your colour scheme

Light or dark comes from the CSS `color-scheme` of your page, not from the operating system. Declare it, or a dark app gets a light editor:

```css
html {
	color-scheme: light dark; /* follow the system */
}
html.dark {
	color-scheme: dark; /* or follow your theme class */
}
```

To pin one component, use its `style` prop: `<Preview style="color-scheme: dark" />`.

A colour you set replaces both the light and the dark default, so set `--qm-danger` and `--qm-review` under each of your schemes, or leave them alone. If you set a dark `--qm-bg` in a light page, set `color-scheme: dark` beside it, so the scrollbar, the selection and the colours you left alone follow.

## Match ours

An optional stylesheet draws the page around the components: labels, buttons, status lines and panels. If you have a design system, keep it and skip this. Quillmark App uses this one:

```js
import '@quillmark/svelte/preset';
```

It follows the same `--qm-*` properties. Its classes go on your own elements, and a class rule of yours that loads after it wins.

| Class         | What it is                                                                      |
| ------------- | ------------------------------------------------------------------------------- |
| `.qm-page`    | The page: ground, text, font and `color-scheme: light dark`. Put it on `<body>` |
| `.qm-panel`   | A plate for your controls                                                       |
| `.qm-label`   | A section label, or the name over a value                                       |
| `.qm-readout` | A value in monospace                                                            |
| `.qm-status`  | A status line, with `.qm-status-error` for a failure                            |
| `.qm-control` | A button or a select                                                            |
| `.qm-measure` | A column at reading width                                                       |

The preset draws a focus ring inside `.qm-page`, `.qm-workspace` and `.qm-embed`, and nowhere else. If you draw your own with a bare `:focus-visible`, keep it off the components, which draw theirs:

```css
:focus-visible:not(:where([data-qm-root], [data-qm-root] *)) {
	outline: 2px solid;
}
```

### The shell

Five classes lay an editor and a preview side by side on a full screen, and one at a time on a narrow one:

```svelte
<div class="qm-workspace">
	<header class="qm-bar">
		<h1>Letters</h1>
		<div class="qm-switch" role="group" aria-label="Visible pane">
			<button class="qm-control" aria-pressed={shown === 1} onclick={() => (shown = 1)}>
				Editor
			</button>
			<button class="qm-control" aria-pressed={shown === 2} onclick={() => (shown = 2)}>
				Preview
			</button>
		</div>
	</header>
	<div class="qm-split" data-qm-show={shown}>
		<section class="qm-frame"><!-- <VisualEditor class="qm-pane" /> --></section>
		<section class="qm-frame"><!-- <Preview /> --></section>
	</div>
</div>
```

| Class           | What it is                                                                             |
| --------------- | -------------------------------------------------------------------------------------- |
| `.qm-workspace` | The screen: a head, the panes under it, and an optional foot                           |
| `.qm-bar`       | A row in the head or the foot                                                          |
| `.qm-split`     | Two equal panes. Under `50rem` wide or `30rem` tall, only the one `data-qm-show` names |
| `.qm-switch`    | The row that picks the pane, hidden while both show                                    |
| `.qm-frame`     | The border around one component                                                        |

Keep both components mounted: a hidden one keeps its scroll and its caret. When a click on the preview lands in the editor on a narrow screen, set `shown` to the editor's pane, or the reader sees nothing happen.

### In a page

To stand the editor and its page in a column of your site, put the same head and split in a `.qm-embed` in place of the `.qm-workspace`:

```svelte
<div class="qm-embed">
	<header class="qm-bar qm-head">
		<div class="qm-switch"><!-- the pane switch --></div>
		<div class="qm-verbs"><!-- your buttons --></div>
	</header>
	<div class="qm-split qm-seam" data-qm-show={shown}>
		<section><!-- <VisualEditor class="qm-pane" /> --></section>
		<section class="qm-sheet">
			<div role="status"><!-- <p class="qm-strip"> while something is wrong --></div>
			<!-- <Preview /> -->
		</section>
	</div>
</div>
```

| Class       | What it is                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `.qm-embed` | The box. It shows one pane when it is under `50rem` wide itself, whatever the window is        |
| `.qm-head`  | One row at the top of the box                                                                  |
| `.qm-verbs` | Buttons at the row's end, at every width. `.qm-lead` outlines the main one                     |
| `.qm-tabs`  | More than two views, as buttons with `aria-pressed` or `aria-selected`. A second row on phones |
| `.qm-seam`  | On the split: the panes meet at a line, with no gap                                            |
| `.qm-sheet` | The preview's pane, with room above the page for a strip                                       |
| `.qm-strip` | What is wrong, over the page: a `<button>` that goes to it, or text, and a `.qm-status`        |

Set the `--qm-*` properties on the `.qm-embed` or above it. The panes are as tall as one letter page; set `grid-template-rows` on your split for another height. In `.qm-tabs`, give the preview's own tab `.qm-switch` too, and it shows only while one pane does.

### The head

`dist/preset/tool.css` has more classes, for a head like Quillmark App's: a title menu, a pane switch and download buttons. Its comments explain each one, and opening the menus is your script.

## What a stylesheet may aim at

- the `--qm-*` dials
- the root classes `.qm-editor`, `.qm-preview`, `.qm-fill` and `.qm-pane`
- `data-qm-card="<kind>"`, on every card in the editor, `document` for the document card
- the preset's classes, on your own elements

```css
[data-qm-card='indorsement'] {
	border-left: 3px solid var(--qm-accent);
}
```

### What is deliberately not public

Every other `qm-*` class, `data-qm-*` attribute and `--_qm-*` property changes without notice. Nothing names a single field.

## Requirements

A browser with `light-dark()` and relative colour syntax, which every major browser has since 2024. Build your CSS for such browsers too, or a minifier rewrites `light-dark()` in a way that leaves the preset's buttons and errors uncoloured. In Vite:

```js
export default defineConfig({
	build: { cssTarget: ['chrome123', 'edge123', 'firefox128', 'safari18'] }
});
```

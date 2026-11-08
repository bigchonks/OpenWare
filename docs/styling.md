# Tool styling

Every tool should look like part of one product and follow the shell's light and dark themes. The shell owns the look: every colour, font, size and space comes from the theme tokens that `@suite/tool-sdk` sets on the tool's page. A tool's CSS uses those tokens and never brings colours or fonts of its own.

The rules with a rule id are hard gates, like the rules in [docs/structure.md](structure.md): a submission that breaks one scores zero. They live in the `style:` section of [`structure.yaml`](../structure.yaml), and the structure checker reports them:

```sh
pnpm structure check
```

Each error names the file, the line, the rule and the fix.

## How tokens reach a tool

1. The tool's `tool.yaml` declares the `ui.theme` capability.
2. `connect()` sets every token on the page's root element as a CSS custom property named `--suite-<name>`, and sets `color-scheme`. When the person switches theme, the values change and the tool's CSS follows.
3. CSS reads a token with `var(--suite-<name>)`, for example `var(--suite-surface)`.

The token names are defined in `packages/tool-sdk/src/theme.ts`. The [SDK README](../packages/tool-sdk/README.md#theme-tokens) lists every token with its purpose and its value in each theme. Names are only ever added, never renamed or removed. Values can change in any release, so never copy a value into a tool. The checker reads the names from the SDK, so a token can be used as soon as the SDK adds it.

## Token families

| Family | Tokens | Use |
|---|---|---|
| Surfaces | `bg`, `surface`, `surface-raised`, `surface-sunken`, `surface-hover`, `surface-active`, `overlay` | Page background, panels and toolbars, cards and popovers, inputs and wells, hovered and pressed controls, modal backdrops |
| Text | `text`, `text-muted`, `text-subtle`, `text-inverse` | Main text, secondary text, placeholders and disabled text, text on a strong fill |
| Borders | `border`, `border-strong` | Dividers, outlines of inputs and controls |
| Accent | `accent`, `accent-text`, `accent-hover`, `accent-active`, `accent-subtle`, `accent-fill`, `accent-fill-hover`, `accent-fill-active`, `accent-fill-text`, `focus` | Links and selected items, the background of a selected row, primary buttons (`accent-fill` with `accent-fill-text`), the focus outline |
| Status | `danger`, `success`, `warning`, `info`, each with a `-subtle` variant, and `danger-fill`, `danger-fill-hover`, `danger-fill-active`, `danger-fill-text` | Status text, the background of a status message, destructive buttons |
| Type | `font-sans`, `font-mono`, `font-size-*`, `font-weight-*`, `line-height`, `line-height-tight` | Fonts, the type scale, weights and line heights |
| Space | `space-*` | Gaps and padding on a 4px scale |
| Shape | `radius-small`, `radius`, `radius-large`, `radius-full` | Corners of controls, panels, dialogs and pills |
| Controls | `control-height-small`, `control-height`, `control-height-large` | Heights of buttons and inputs |
| Elevation | `shadow-small`, `shadow`, `shadow-large` | Shadows of buttons, popovers and dialogs |
| Motion | `duration-fast`, `duration`, `easing` | Transition timing |
| Layers | `z-header`, `z-modal`, `z-toast` | Stacking order |

The `*` families are scales, such as `font-size-sm` and `space-4`. The SDK README lists every step.

## Rules

The name in brackets is the rule id that appears in checker errors. The colour, font, token and `!important` rules apply to the tool's stylesheets (`src/main.css` and the stylesheets next to components), to `style` attributes in components and `src/main.tsx`, and to `<style>` elements and `style` attributes in `index.html`. In a `style` attribute the checker reads strings and object literals, including both branches of a condition and both sides of `&&`, `||` and `??`. Values computed at runtime are not checked.

### Colours come from tokens `[style-color-literal]`

No colour literals: hex values such as `#1b1b1b`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, named colours such as `white` and system colours such as `Canvas`. Allowed are tokens, `transparent`, `currentColor`, `inherit`, `initial`, `unset`, and `color-mix()` whose colours are tokens or these keywords. Custom properties count too, so `--brand: #0b5ecb` fails.

```css
/* Bad */
.toolbar {
	background: #232323;
	border-block-end: 1px solid rgb(255 255 255 / 0.1);
	color: white;
}

/* Good */
.toolbar {
	background: var(--suite-surface);
	border-block-end: 1px solid var(--suite-border);
	color: var(--suite-text);
}
```

A tint of a token is a mix with `transparent`:

```css
.row:hover {
	background: color-mix(in srgb, var(--suite-accent) 12%, transparent);
}
```

The same holds in components:

```tsx
// Bad
<span style={{ color: "#c12115" }}>{error()}</span>

// Good: a class in the component's stylesheet
<span class="merge-panel__error">{error()}</span>
```

### Fonts and sizes come from tokens `[style-font]`

`font-family` uses only `var(--suite-font-sans)` or `var(--suite-font-mono)`, or `inherit`. Tools load no web fonts, so `@font-face` fails too. `font-size` uses only a `var(--suite-font-size-*)` token, `em`, `%` or `inherit`. The `font` shorthand may combine these tokens with the `font-weight-*` and `line-height` tokens and keywords such as `bold` and `italic`, or be `font: inherit`.

```css
/* Bad */
h2 {
	font-family: "Inter", sans-serif;
	font-size: 18px;
}

/* Good */
h2 {
	font-family: var(--suite-font-sans);
	font-size: var(--suite-font-size-lg);
}

small {
	font-size: 0.875em;
}

button {
	font: inherit;
}
```

### Every token exists `[style-unknown-token]`

Every `var(--suite-<name>)` names a token the SDK defines. An unknown name is always empty, so the property silently falls back to the browser default. The error suggests the closest token name.

```css
/* Bad */
a {
	color: var(--suite-link);
}

/* Good */
a {
	color: var(--suite-accent);
}
```

### No `!important` `[style-important]`

`!important` overrides the cascade, so later rules and theme changes cannot reach the value. Use a more specific selector, or move the rule later in the file.

```css
/* Bad */
.page-list button {
	padding: 0 !important;
}

/* Good */
.page-list .page-list__thumb {
	padding: 0;
}
```

### The tool asks for the theme `[style-theme]`

`tool.yaml` declares `ui.theme`. Without it the shell sends no tokens and every `var(--suite-*)` is empty.

```yaml
# Bad
id: pdf-toolkit
name: PDF toolkit
capabilities: [files.open, files.save]
```

```yaml
# Good
id: pdf-toolkit
name: PDF toolkit
capabilities: [ui.theme, files.open, files.save]
```

## Recommended patterns

These are not checked. They keep a tool consistent with the shell and the other tools, and the accessibility points are part of the [quality rubric](../product/rubric.md). The snippets come from `tools/example` and the starter that `pnpm structure new tool` writes, and use only tokens. The page, button, input and notice rules belong in `src/main.css`, the frame's layout in `src/app/frame.css`, and the rules of one component in the stylesheet next to it. Snippets for one component start with its class, such as `.merge-panel`; use your component's class instead.

### The frame

A tool is one piece of software, not a page of separate panels. Its frame, in `src/app/`, lays out the whole tool the way a desktop application does: a toolbar across the top, the workspace below it where the user works on the open document, and, when the tool needs one, a side panel with the details and options of what is open or selected. Each feature adds its parts to the frame, such as a toolbar button, a menu item, behaviour in the workspace or a section in the side panel, and reads and changes the open document through `src/model/` ([docs/structure.md](structure.md)). When a product spec has an interface section, it describes the frame for that tool, and every feature follows it.

```tsx
export function Frame(props: { suite: Suite }) {
	return (
		<main class="frame">
			<header class="toolbar">
				<h1>Example</h1>
				<p>Shows every SDK capability.</p>
			</header>
			<InspectPanel suite={props.suite} />
			<aside class="side-panel" aria-label="Account">
				<AccountPanel suite={props.suite} />
			</aside>
		</main>
	);
}
```

The frame fills the window. The toolbar spans the top and stays in view while the workspace scrolls; the workspace takes the rest, with the side panel beside it on wide screens and below it on narrow ones:

```css
.frame {
	display: grid;
	grid-template-areas:
		"toolbar"
		"workspace"
		"side";
	grid-template-columns: minmax(0, 1fr);
	grid-template-rows: auto 1fr auto;
	min-block-size: 100dvh;
}

@media (min-width: 960px) {
	.frame {
		grid-template-areas:
			"toolbar toolbar"
			"workspace side";
		grid-template-columns: minmax(0, 1fr) minmax(18rem, 24rem);
		grid-template-rows: auto 1fr;
	}
}
```

### Toolbar

The toolbar sits on `surface` and draws its divider with an inset `box-shadow` instead of a border, so a row that holds buttons keeps its height. Menus such as File and Edit come first, then the actions people use most as buttons, grouped by what they act on, and the tool's main action, such as Save, last as a `primary` button; give the element just before it `margin-inline-end: auto` so it sits at the end. An action that does not apply right now, such as Rotate with no page selected, is disabled, not hidden, so the toolbar does not move. When the shell's header already names the tool, a visually hidden `h1` keeps the page's heading for assistive technology.

```css
.toolbar {
	position: sticky;
	inset-block-start: 0;
	z-index: var(--suite-z-header);
	display: flex;
	flex-wrap: wrap;
	grid-area: toolbar;
	align-items: center;
	gap: var(--suite-space-2) var(--suite-space-4);
	min-block-size: var(--suite-control-height-large);
	padding: var(--suite-space-1) var(--suite-space-4);
	background: var(--suite-surface);
	box-shadow: inset 0 -1px 0 var(--suite-border);
}
```

### Menus

A menu opens from a button with `aria-haspopup="menu"` and `aria-expanded`, and holds a `role="menu"` element of `role="menuitem"` buttons. Opening it focuses its first item; Arrow Down and Arrow Up move between the items, Home and End jump to the ends, Escape closes it and returns the focus to its button, and choosing an item or clicking outside closes it. This is the WAI-ARIA menu button pattern.

```tsx
<div class="menu">
	<button type="button" class="quiet" aria-haspopup="menu" aria-expanded={open()} aria-controls="file-menu" onClick={toggle}>
		File
	</button>
	<div class="menu__list" role="menu" id="file-menu" hidden={!open()}>
		<button type="button" role="menuitem" onClick={openPdf}>Open PDF</button>
		<button type="button" role="menuitem" onClick={addPdfs}>Add PDFs</button>
	</div>
</div>
```

```css
.menu {
	position: relative;
}

.menu__list {
	position: absolute;
	inset-block-start: calc(100% + var(--suite-space-1));
	inset-inline-start: 0;
	z-index: var(--suite-z-modal);
	display: grid;
	min-inline-size: 14rem;
	padding: var(--suite-space-1);
	background: var(--suite-surface-raised);
	border: 1px solid var(--suite-border);
	border-radius: var(--suite-radius);
	box-shadow: var(--suite-shadow);
}

.menu__list[hidden] {
	display: none;
}

.menu__list [role="menuitem"] {
	--button-bg: transparent;
	justify-content: flex-start;
	padding: 0 var(--suite-space-3);
	border-radius: var(--suite-radius-small);
	font-weight: var(--suite-font-weight-regular);
}
```

### Workspace and selection

The workspace shows the open document itself: its pages, images, rows or canvas. Things the user picks one or several of are a `role="listbox"` with `aria-multiselectable="true"`, each item a `role="option"` with `aria-selected`. Selection works as in desktop applications: a click selects one item, Shift and a click selects every item from the last clicked one, Control and a click (Command on macOS) adds or removes one, Control and A selects all, and Escape clears the selection. Only one item is in the tab order at a time (`tabindex="0"`, the others `-1`), and the arrow keys move the focus between items. A selected item has `accent-subtle` behind it and an inset `accent` outline, and a hovered one `surface-hover`. When nothing is open, the workspace says how to start and offers the main action as a `primary` button. An item's accessible name must hold all of its visible text, as speech users say what they see, so a decorative number such as a page's position is drawn with a CSS counter (`counter-increment` on the item, `content: counter(page)` on a pseudo-element), not written as text.

```css
.page-tile:hover {
	background: var(--suite-surface-hover);
}

.page-tile[aria-selected="true"] {
	background: var(--suite-accent-subtle);
	box-shadow: inset 0 0 0 2px var(--suite-accent);
}
```

Reordering by dragging uses the HTML drag events (`draggable="true"`, `dragstart`, `dragover` and `drop`), with a keyboard alternative such as Alt and an arrow key.

### Side panel

The side panel sits on `surface` with an inset divider toward the workspace. It holds sections, each a `<section>` labelled by its `h2`, that start with a `.panel-header` row: the `h2`, then the section's actions, primary first. Group the parts of a section with small `h3` labels in `text-muted` and `font-size-sm`, as the example's account section does.

```tsx
<section class="account-panel" aria-labelledby="account-heading">
	<div class="panel-header">
		<h2 id="account-heading">Account and cloud</h2>
	</div>
	...
</section>
```

```css
.side-panel {
	display: flex;
	flex-direction: column;
	grid-area: side;
	gap: var(--suite-space-4);
	padding: var(--suite-space-4);
	background: var(--suite-surface);
	box-shadow: inset 1px 0 0 var(--suite-border);
}

.panel-header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--suite-space-2) var(--suite-space-4);
	min-block-size: var(--suite-space-12);
	padding: var(--suite-space-2) var(--suite-space-4);
	box-shadow: inset 0 -1px 0 var(--suite-border);
}

.panel-header h2 {
	margin-inline-end: auto;
}
```

### Dialogs

An action that needs options before it runs, such as the text of a watermark, opens a dialog: a native `<dialog>` opened with `showModal()` and labelled by its heading, with the options, a `primary` Apply button and a Cancel button. `showModal()` keeps the focus inside the dialog and closes it on Escape. A problem with the options shows as an alert inside the dialog, which stays open.

```css
dialog {
	padding: var(--suite-space-6);
	border: 1px solid var(--suite-border);
	border-radius: var(--suite-radius-large);
	background: var(--suite-surface-raised);
	color: var(--suite-text);
	box-shadow: var(--suite-shadow-large);
}

dialog::backdrop {
	background: var(--suite-overlay);
}
```

### Buttons

There are three kinds, with the height, padding and colours of the shell's buttons. Neutral buttons sit on `surface-hover`. The one main action of a toolbar or section is `primary`, on the `accent-fill` tokens with `accent-fill-text`. Minor actions, such as Clear, are `quiet` and have no fill until hovered. Each kind has a hover and a pressed state, and disabled buttons use `text-subtle`.

```css
button {
	--button-bg: var(--suite-surface-hover);
	--button-bg-hover: var(--suite-surface-active);
	--button-bg-active: color-mix(in srgb, var(--suite-surface-active), var(--suite-text) 10%);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: var(--suite-space-2);
	min-block-size: var(--suite-control-height);
	padding: 0 var(--suite-space-4);
	border: 0;
	border-radius: var(--suite-radius-full);
	background: var(--button-bg);
	color: var(--suite-text);
	font: inherit;
	font-weight: var(--suite-font-weight-medium);
	white-space: nowrap;
	cursor: pointer;
}

button:hover:enabled {
	background: var(--button-bg-hover);
}

button:active:enabled {
	background: var(--button-bg-active);
}

button.primary {
	--button-bg: var(--suite-accent-fill);
	--button-bg-hover: var(--suite-accent-fill-hover);
	--button-bg-active: var(--suite-accent-fill-active);
	color: var(--suite-accent-fill-text);
}

button.quiet {
	--button-bg: transparent;
	--button-bg-hover: var(--suite-surface-hover);
	--button-bg-active: var(--suite-surface-active);
}

button:disabled {
	color: var(--suite-text-subtle);
	cursor: not-allowed;
}

button.primary:disabled {
	background: var(--suite-surface-hover);
}
```

Ask before destroying work with `suite.ui.dialog({ tone: "danger" })`: the shell shows the red confirm button. A destructive button of the tool's own uses the `danger-fill` tokens with `danger-fill-text`.

### Inputs, labels and wells

Inputs, selects and text areas sit on `surface-sunken` with a `border-strong` outline, and placeholders use `text-subtle`. Every input has a visible label. Put the label text above its input by wrapping both in a `.field` label:

```tsx
<label class="field">
	Pages to extract
	<input value={pages()} onInput={(event) => setPages(event.currentTarget.value)} />
</label>
```

Read-only results, such as a preview of an opened file, sit in a well on `surface-sunken` with a `border` outline.

```css
:where(input:not([type="checkbox"], [type="radio"], [type="range"])),
select,
textarea {
	min-block-size: var(--suite-control-height);
	padding: 0 var(--suite-space-3);
	border: 1px solid var(--suite-border-strong);
	border-radius: var(--suite-radius);
	background: var(--suite-surface-sunken);
	color: var(--suite-text);
	font: inherit;
}

::placeholder {
	color: var(--suite-text-subtle);
}

.field {
	display: grid;
	gap: var(--suite-space-1);
}

.merge-panel__well {
	padding: var(--suite-space-3);
	background: var(--suite-surface-sunken);
	border: 1px solid var(--suite-border);
	border-radius: var(--suite-radius);
}
```

### Tables and lists

Show results in a real `<table>` with `<th scope="col">` headers, or a `<ul>` with a label. A table that follows the panel header runs edge to edge, so its text lines up with the `h2`. Headers are small, muted and stay on one line, rows are divided by `border`, the first column takes the spare width so the columns after it stay against the end edge, numbers line up at the end with tabular figures, and long names wrap instead of widening the page.

```css
.merge-panel > table {
	inline-size: calc(100% + 2 * var(--suite-space-4));
	margin-inline: calc(-1 * var(--suite-space-4));
	border-collapse: collapse;
	font-variant-numeric: tabular-nums;
}

.merge-panel > .panel-header + table {
	margin-block-start: calc(-1 * var(--suite-space-4));
}

.merge-panel th,
.merge-panel td {
	padding: var(--suite-space-2) var(--suite-space-4);
	border-block-end: 1px solid var(--suite-border);
	text-align: start;
}

.merge-panel th {
	font-size: var(--suite-font-size-sm);
	font-weight: var(--suite-font-weight-medium);
	color: var(--suite-text-muted);
	white-space: nowrap;
}

.merge-panel th:first-child {
	inline-size: 100%;
}

.merge-panel td:first-child {
	overflow-wrap: anywhere;
}

.merge-panel tbody tr:last-child td {
	border-block-end: 0;
}

.merge-panel .merge-panel__number {
	text-align: end;
	white-space: nowrap;
}
```

Checksums and other codes use `font-mono`. A list without bullets sits in a well like the one above. Safari only reads a list as a list when its items show a marker, so give each item an invisible one:

```css
.merge-panel__files li::before {
	content: "\200B";
	position: absolute;
}
```

### Empty states

Before there is anything to show, the workspace or section says so: a decorative icon, one short sentence in `text`, and a hint in `text-muted` that names the action that starts the work.

```tsx
<div class="merge-panel__empty">
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">...</svg>
	<p class="merge-panel__empty-title">No PDFs added yet.</p>
	<p>Add PDFs to merge them into one file.</p>
</div>
```

```css
.merge-panel__empty {
	display: flex;
	flex: 1;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: var(--suite-space-1);
	padding: var(--suite-space-10) var(--suite-space-6);
	text-align: center;
	color: var(--suite-text-muted);
}

.merge-panel__empty p {
	margin: 0;
}

.merge-panel__empty svg {
	inline-size: 40px;
	block-size: 40px;
	margin-block-end: var(--suite-space-2);
}

.merge-panel__empty-title {
	font-size: var(--suite-font-size-lg);
	font-weight: var(--suite-font-weight-medium);
	color: var(--suite-text);
}
```

### Slow work

Anything that takes more than a moment shows a `<progress>` element with an accessible name, and disables the button that started it. With a `value` the bar fills up to it. Without one the bar is indeterminate: a segment sweeps across it, and stands still in the middle when the person asks for less motion. The example draws a thin bar of this kind on the bottom edge of its panel header. A plain bar looks like this:

```css
.merge-panel progress {
	inline-size: 100%;
	block-size: 6px;
	border: 0;
	border-radius: var(--suite-radius-full);
	background: var(--suite-surface-active);
	appearance: none;
	overflow: hidden;
}

.merge-panel progress::-webkit-progress-bar {
	background: transparent;
}

.merge-panel progress::-webkit-progress-value {
	background: var(--suite-accent-fill);
}

.merge-panel progress::-moz-progress-bar {
	background: var(--suite-accent-fill);
}

.merge-panel progress:indeterminate {
	background:
		linear-gradient(var(--suite-accent-fill) 0 0) 50% / 30% 100% no-repeat
		var(--suite-surface-active);
}

.merge-panel progress:indeterminate::-moz-progress-bar {
	background: transparent;
}

@media (prefers-reduced-motion: no-preference) {
	.merge-panel progress:indeterminate {
		animation: merge-panel-progress 1.2s var(--suite-easing) infinite;
	}
}

@keyframes merge-panel-progress {
	from {
		background-position: -50% 0;
	}

	to {
		background-position: 150% 0;
	}
}
```

### Results and errors

Announce a result in an element with `role="status"` that is on the page before the result arrives, and an error in an element with `role="alert"` that appears when the error happens. A short message box is a `.notice`: `info` colours by default, `.notice--success` and `.notice--danger` for the other outcomes. A toast from `suite.ui.toast` is announced by the shell, so do not announce the same result twice.

```tsx
<Show when={state.error()}>
	{(message) => <p role="alert" class="notice notice--danger">{message()}</p>}
</Show>
```

```css
.notice {
	padding: var(--suite-space-2) var(--suite-space-3);
	border-radius: var(--suite-radius);
	background: var(--suite-info-subtle);
	color: var(--suite-info);
}

.notice--success {
	background: var(--suite-success-subtle);
	color: var(--suite-success);
}

.notice--danger {
	background: var(--suite-danger-subtle);
	color: var(--suite-danger);
}
```

Other panels in the same tool have their own status elements, so a test finds the status inside its own panel: `tool.getByRole("region", { name: "Merge PDFs" }).getByRole("status")`.

### Everything else

- **Spacing and corners.** Take padding, gaps and margins from `space-*`, corners from `radius-*`, and control heights from `control-height-*`.
- **Focus.** Every control shows a focus ring: `outline: 2px solid var(--suite-focus)` with `outline-offset: 2px` on `:focus-visible`.
- **Both themes.** The shell starts in dark. Check every screen in dark and light with the shell's Theme menu, and never assume a dark or a light background.
- **Phone width.** Every screen works from 360px wide without scrolling sideways: toolbars and panel headers wrap, panels stack, and long names wrap with `overflow-wrap: anywhere`.
- **Icons.** Inline SVG icons use `fill="currentColor"` or `stroke="currentColor"` so they take the text colour, and `aria-hidden="true"` when text says the same. A button that shows only an icon needs an accessible name, such as `aria-label="Remove page"`.
- **Motion.** Time transitions with `duration-fast` or `duration` and `easing`, and only run them when the person allows motion:

```css
@media (prefers-reduced-motion: no-preference) {
	button {
		transition: background-color var(--suite-duration-fast) var(--suite-easing);
	}
}
```

- **Classes, not inline styles.** Keep styles in `main.css` and in the stylesheet next to each component. A `style` attribute is only for values computed at runtime, such as a width in pixels.

## Where to start

`tools/example` is the reference implementation and passes every rule. Its `main.css` holds the page, toolbar, panel, button, notice and focus patterns, and each panel's stylesheet holds the rest, such as the inspect panel's table, progress bar and empty state. `pnpm structure new tool` writes a `src/main.tsx` with the `h1` directly in `<main>`, a `src/main.css` starter with the page, toolbar, panel, input, button, notice, focus and motion patterns above (the same as the PDF toolkit's), and an `index.html` that declares `<meta name="color-scheme" content="dark light">` so the page matches the shell before the theme arrives. `src/main.css` and each component stylesheet are limited to 200 lines, so put a feature's styles in the stylesheet next to its component.

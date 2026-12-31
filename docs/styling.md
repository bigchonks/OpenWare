# Tool styling

Every tool should look like part of one product and take its colours from the theme the shell gives it. The shell owns the look: every colour, font, size and space comes from the theme tokens that `@openware/tool-sdk` sets on the tool's page, and every browser tool inherits Openware stylesheet, which styles the parts all tools share. A tool's own rules override it. A tool's CSS uses those tokens and never brings colours or fonts of its own.

The rules with a rule id are hard gates, like the rules in [docs/structure.md](structure.md): a submission that breaks one scores zero. They live in the `style:` section of [`structure.yaml`](../structure.yaml), and the structure checker reports them:

```sh
pnpm structure check
```

Each error names the file, the line, the rule and the fix.

## How tokens reach a tool

1. The tool's `tool.yaml` declares the `ui.theme` capability.
2. `connect()` sets every token on the page's root element as a CSS custom property named `--openware-<name>`, and sets `color-scheme`. A browser tool always receives the dark theme, the shell's only one. A native tool follows the system's light or dark setting.
3. CSS reads a token with `var(--openware-<name>)`, for example `var(--openware-surface)`.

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
| Shape | `radius-small`, `radius`, `radius-large`, `radius-full` | Corners of badges and menu items, inputs and panels, dialogs, buttons and pills |
| Controls | `control-height-small`, `control-height`, `control-height-large` | Heights of buttons and inputs |
| Elevation | `shadow-small`, `shadow`, `shadow-large` | Shadows of buttons, popovers and dialogs |
| Motion | `duration-fast`, `duration`, `easing` | Transition timing |
| Layers | `z-header`, `z-modal`, `z-toast` | Stacking order |

The `*` families are scales, such as `font-size-sm` and `space-4`. The SDK README lists every step.

## Openware stylesheet

Every browser tool inherits one stylesheet, [`packages/tool-sdk/styles/openware.css`](../packages/tool-sdk/styles/openware.css). `@openware/tool-build` imports it at the start of the tool's entry, so a tool gets it without doing anything. It styles the page and the parts every tool shares:

| Part | Elements and classes |
|---|---|
| Page | `body`, headings, links, `code`, focus rings, `.visually-hidden`, `.touch-only` |
| Frame | `.frame`, `.toolbar`, `.toolbar__group`, `.toolbar__divider`, `.toolbar__end`, `.workspace`, `.side-panel`, `.side-panel--closable`, `.panel-header` |
| Buttons | `button`, `.primary`, `.quiet`, `.danger`, a toggle button with `aria-pressed="true"` |
| Icon buttons | `.icon-button`, `.icon-button--small`, `.icon-button__control`, `.icon-button__tooltip` |
| Menus | `.menu-bar`, `.menu-bar__open`, `.menu`, `.menu__list`, `role="menuitem"`, `role="menuitemcheckbox"` and `role="menuitemradio"` with their `aria-checked` mark, and the arrow of an item that opens a submenu |
| Selection | each `role="option"` in a `role="listbox"`, hovered and `aria-selected` |
| Inputs | `input`, `select`, `textarea`, also when disabled, `.field`, `.well` |
| Dialogs | `dialog` |
| Tables | `.table`, `.table__number` |
| States | `.empty-state`, `.empty-state__title`, `progress`, `.notice`, `.notice--success`, `.notice--warning`, `.notice--danger` |
| Other people | `.other-frame`, `.other-text`, `.other-cursor`, `.other-name`, `.other-initial` |

Its rules sit in the `openware` cascade layer and a tool's rules sit outside any layer, so a tool's rule always wins over Openware's, whatever its selector. The one exception is where menus and dialogs lie [on a phone](#phones). To change a part for one tool, write the rule in the tool's stylesheet: `.toolbar { gap: var(--openware-space-4); }` widens that tool's toolbar gaps and leaves the rest of the toolbar as it is. The rules below apply to a tool's own CSS as they do everywhere. Class names are only ever added, never renamed or removed. Native tools do not use the stylesheet; they take the same tokens.

## Rules

The name in brackets is the rule id that appears in checker errors. The colour, font, token and `!important` rules apply to the tool's stylesheets (`src/main.css` and the stylesheets next to components), to `style` attributes in components and `src/main.tsx`, and to `<style>` elements and `style` attributes in `index.html`. In a `style` attribute the checker reads strings and object literals, including both branches of a condition and both sides of `&&`, `||` and `??`. The colour and token rules also apply to the colour attributes of elements in components, `fill`, `stroke`, `color`, `stop-color`, `flood-color` and `lighting-color`, as in an inline SVG: `fill="#1b1b1b"` fails, and `fill="currentColor"`, `fill="none"`, `fill="var(--openware-accent)"` and `fill="url(#gradient)"` pass. Values computed at runtime are not checked.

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
	background: var(--openware-surface);
	border-block-end: 1px solid var(--openware-border);
	color: var(--openware-text);
}
```

A tint of a token is a mix with `transparent`:

```css
.row:hover {
	background: color-mix(in srgb, var(--openware-accent) 12%, transparent);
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

`font-family` uses only `var(--openware-font-sans)` or `var(--openware-font-mono)`, or `inherit`. Tools load no web fonts, so `@font-face` fails too. `font-size` uses only a `var(--openware-font-size-*)` token, `em`, `%` or `inherit`. The `font` shorthand may combine these tokens with the `font-weight-*` and `line-height` tokens and keywords such as `bold` and `italic`, or be `font: inherit`.

```css
/* Bad */
h2 {
	font-family: "Inter", sans-serif;
	font-size: 18px;
}

/* Good */
h2 {
	font-family: var(--openware-font-sans);
	font-size: var(--openware-font-size-lg);
}

small {
	font-size: 0.875em;
}

button {
	font: inherit;
}
```

### Every token exists `[style-unknown-token]`

Every `var(--openware-<name>)` names a token the SDK defines. An unknown name is always empty, so the property silently falls back to the browser default. The error suggests the closest token name.

```css
/* Bad */
a {
	color: var(--openware-link);
}

/* Good */
a {
	color: var(--openware-accent);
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

`tool.yaml` declares `ui.theme`. Without it the shell sends no tokens and every `var(--openware-*)` is empty.

```yaml
# Bad
id: press
name: Press
capabilities: [files.open, files.save]
```

```yaml
# Good
id: press
name: Press
capabilities: [ui.theme, files.open, files.save]
```

## Recommended patterns

Openware stylesheet already styles these patterns, so each part below names its classes and shows the markup that uses them. They are not checked one by one, but a tool that follows them looks and works like the rest of Openware, and a round's winner goes through the accessibility spec before it merges ([validation.md](validation.md#the-winner-check)). A tool's own rules go in `src/main.css`, the frame's in `src/app/frame.css`, and a component's in the stylesheet next to it. Snippets for one component start with its class, such as `.merge-panel`; use your component's class instead.

### The frame

A tool is one piece of software, not a page of separate panels. Its frame, in `src/app/`, lays out the whole tool the way a desktop application does: a toolbar across the top, the workspace below it where the user works on the open document, and, when the tool needs one, a side panel with the details and options of what is open or selected. Each feature adds its parts to the frame, such as a toolbar button, a menu item, behaviour in the workspace or a section in the side panel, and reads and changes the open document through `src/model/` ([docs/structure.md](structure.md)). When a product spec has an interface section, it describes the frame for that tool, and every feature follows it.

```tsx
export function Frame(props: { openware: Openware }) {
	return (
		<main class="frame">
			<header class="toolbar">
				<h1>Example</h1>
				<p>Shows every SDK capability.</p>
			</header>
			<InspectPanel openware={props.openware} />
			<aside class="side-panel" aria-label="Account">
				<AccountPanel openware={props.openware} />
			</aside>
		</main>
	);
}
```

The frame fills the window. The toolbar spans the top and stays in view while the workspace scrolls; the workspace takes the rest, with the side panel beside it on wide screens and below it on narrow ones. Openware stylesheet lays out `.frame` this way, with the grid areas `toolbar`, `workspace` and `side`; give the workspace the `.workspace` class, as the example does on its inspect section.

### Toolbar

The toolbar sits on `surface` and draws its divider with an inset `box-shadow` instead of a border, so a row that holds buttons keeps its height. Menus such as File and Edit come first, then the actions people use most as icon buttons, grouped by what they act on with a thin divider between groups, and the tool's main action, such as Save, last as a `primary` button; give it `.toolbar__end` so it sits at the end. An action that does not apply right now, such as Rotate with no page selected, is disabled, not hidden, so the toolbar does not move. When the shell's header already names the tool, a visually hidden `h1` keeps the page's heading for assistive technology.

The divider is a `<span class="toolbar__divider" role="separator" aria-orientation="vertical">`. Openware stylesheet styles `.toolbar` and `.toolbar__divider`.

### Icon buttons and tooltips

An action is an icon button wherever it can be one. A button shows its name as text only where an icon cannot do the job:

- a menu and the items in it,
- the buttons of a dialog or a form, such as Export and Cancel,
- a toolbar's one main action, such as Save,
- the action of an empty state, such as Import audio,
- an action that no icon of the set shows in a way people would know.

Everything else is an icon button: the actions of a toolbar, of a panel's header, of a row in a list, of a track's panel or a clip's title bar, and every toggle among them, such as Mute, Solo and Loop. A control that repeats, once for each track, row or clip, is always an icon button, so the rows stay short and line up. Never shorten a name to make a text button fit, as in M for Mute: that is a letter in an icon's place.

An icon button is square, `control-height` on each side, with an icon and no text. The button's accessible name is the action's name alone, in `aria-label`. A tooltip shows that name, with the shortcut when there is one, such as Undo (Ctrl+Z), while the pointer rests on the button or the keyboard focuses it, and hides on Escape. The tooltip is a `role="tooltip"` element that the button names in `aria-describedby`. Put the pointer listeners on a wrapper, because browsers send no pointer events to a disabled button.

A toggle is the same button with `aria-pressed`, which Openware stylesheet shows in the accent colour while it is on. A crowded place, such as a track's panel or a clip's title bar, takes the small icon button: add `icon-button--small` to the wrapper, which makes the button `control-height-small` on each side, and give the icon `size={16}`.

Everything a panel holds shows at the size the panel opens with. A track's panel fits all of its buttons and sliders in a new track's height, and a track cannot be dragged shorter than its panel: Collapse is how a track becomes a thin row. A control never runs out of its panel under what lies below it.

Icons come from `lucide-solid`, at `size={20}` and `strokeWidth={1.5}` so they match the shell's, with `aria-hidden="true"`. Use the icon people expect: `RotateCcw` and `RotateCw` to rotate, `Undo2` and `Redo2`, `Trash2` to delete, `CopyPlus` to duplicate, `VolumeX` to mute, `Headphones` to solo, `SlidersHorizontal` for effects or settings.

```tsx
<span class="icon-button" onPointerEnter={show} onPointerLeave={hide}>
	<button
		type="button"
		class="icon-button__control"
		aria-label="Rotate right"
		aria-describedby="rotate-right-tip"
		disabled={none()}
		onClick={rotateRight}
		onFocus={show}
		onBlur={hide}
	>
		<RotateCw size={20} strokeWidth={1.5} aria-hidden="true" />
	</button>
	<span id="rotate-right-tip" role="tooltip" class="icon-button__tooltip" hidden={!shown()}>
		Rotate right
	</span>
</span>
```

Openware stylesheet styles `.icon-button`, `.icon-button--small`, `.icon-button__control` and `.icon-button__tooltip`.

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

An item that turns a setting on or off is a `role="menuitemcheckbox"` button, and one of several choices a `role="menuitemradio"` button, each with `aria-checked`. Openware stylesheet draws a check mark or a dot before the text of a checked item and keeps the same room before an unchecked one and before the plain items of the same menu, so the texts of a menu line up. The mark is not text, so the item's accessible name stays its text alone.

An item that opens a submenu is a `role="menuitem"` button with `aria-haspopup="menu"` and `aria-expanded`, in a `.menu` of its own inside the list, with the submenu's `.menu__list` after it. Right Arrow, Enter, a click or hovering opens the submenu and focuses its first item; Left Arrow or Escape closes it and returns the focus to the item.

```tsx
<div class="menu__list" role="menu" id="file-menu" hidden={!open()}>
	<button type="button" role="menuitem" onClick={exportAudio}>Export Audio</button>
	<div class="menu" role="none">
		<button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sending()} onClick={openSending}>
			Send To
		</button>
		<div class="menu__list" role="menu" aria-label="Send To" hidden={!sending()}>
			<button type="button" role="menuitem" onClick={sendSelection}>Selected Audio</button>
		</div>
	</div>
</div>
```

Every item that opens a submenu shows an arrow at its end, pointing the way the submenu opens, so a person can tell it from an item that runs a command. Openware stylesheet draws the arrow from `aria-haspopup="menu"`: never leave the attribute out, and never draw an arrow of the tool's own. It also keeps the item lit while its submenu is open and opens the submenu beside the item; give the submenu `.menu__list--before` when there is no room after the item. Native tools get the same arrow from `ui::submenu`.

Openware stylesheet styles `.menu`, `.menu__list` and its menu items.

### Workspace and selection

The workspace shows the open document itself: its pages, images, rows or canvas. Things the user picks one or several of are a `role="listbox"` with `aria-multiselectable="true"`, each item a `role="option"` with `aria-selected`. Selection works as in desktop applications: a click selects one item, Shift and a click selects every item from the last clicked one, Control and a click (Command on macOS) adds or removes one, Control and A selects all, and Escape clears the selection. Only one item is in the tab order at a time (`tabindex="0"`, the others `-1`), and the arrow keys move the focus between items. A selected item has `accent-subtle` behind it and an inset `accent` outline, and a hovered one `surface-hover`. When nothing is open, the workspace says how to start and offers the main action as a `primary` button. Items show their content, not a placeholder: a page tile shows a picture of the page as it prints, drawn with the project's renderer, such as pdf.js, and a slider lets the user make the tiles larger. The picture's colours are the document's own, painted inside its canvas, so it needs no colour tokens; keep its image decorative, with an empty `alt` or `aria-hidden="true"`, so the tile's name stays its text. An item's accessible name must hold all of its visible text, as speech users say what they see, so a decorative number such as a page's position is drawn with a CSS counter (`counter-increment` on the item, `content: counter(page)` on a pseudo-element), not written as text.

Openware stylesheet gives every `role="option"` in a `role="listbox"` its hovered and selected look.

Reordering by dragging uses the HTML drag events (`draggable="true"`, `dragstart`, `dragover` and `drop`), with a keyboard alternative such as Alt and an arrow key.

### Side panel

The side panel sits on `surface` with an inset divider toward the workspace: along its top while it is below the workspace, and along its side on wide screens. It holds sections, each a `<section>` labelled by its `h2`, that start with a `.panel-header` row: the `h2`, then the section's actions, primary first. Group the parts of a section with small `h3` labels in `text-muted` and `font-size-sm`, as the example's account section does.

```tsx
<section class="account-panel" aria-labelledby="account-heading">
	<div class="panel-header">
		<h2 id="account-heading">Account and cloud</h2>
	</div>
	...
</section>
```

Openware stylesheet styles `.side-panel` and `.panel-header`.

### Dialogs

An action that needs options before it runs, such as the text of a watermark, opens a dialog: a native `<dialog>` opened with `showModal()` and labelled by its heading, with the options, a `primary` Apply button and a Cancel button. `showModal()` keeps the focus inside the dialog and closes it on Escape. A problem with the options shows as an alert inside the dialog, which stays open.

Openware stylesheet styles `dialog` and its backdrop.

### Buttons

There are three kinds, with the height, padding and colours of the shell's buttons. Neutral buttons sit on `surface-hover`. The one main action of a toolbar or section is `primary`, on the `accent-fill` tokens with `accent-fill-text`. Minor actions, such as Clear, are `quiet` and have no fill until hovered. Each kind has a hover and a pressed state, and disabled buttons use `text-subtle`. A toggle button carries `aria-pressed`; while it is `"true"` the button sits on `accent-subtle` with `accent` text, whatever its kind.

Openware stylesheet styles `button`, `.primary`, `.quiet`, `.danger` and buttons with `aria-pressed="true"`.

Ask before destroying work with `openware.ui.dialog({ tone: "danger" })`: the shell shows the red confirm button. A destructive button of the tool's own is `.danger`, on the `danger-fill` tokens with `danger-fill-text`.

### Inputs, labels and wells

Inputs, selects and text areas sit on `surface-sunken` with a `border-strong` outline, and placeholders use `text-subtle`. Every input has a visible label. Put the label text above its input by wrapping both in a `.field` label:

```tsx
<label class="field">
	Pages to extract
	<input value={pages()} onInput={(event) => setPages(event.currentTarget.value)} />
</label>
```

Read-only results, such as a preview of an opened file, sit in a `.well` on `surface-sunken` with a `border` outline.

A disabled input, select or text area has a `border` outline, `text-subtle` text and the not-allowed cursor. File and colour pickers and `submit`, `button` and `reset` inputs keep the browser's look, also when disabled.

Openware stylesheet styles inputs, `.field` and `.well`.

### Tables and lists

Show results in a real `<table>` with `<th scope="col">` headers, or a `<ul>` with a label. A table that follows the panel header runs edge to edge, so its text lines up with the `h2`. Headers are small, muted and stay on one line, rows are divided by `border`, the first column takes the spare width so the columns after it stay on one line against the end edge, numbers line up at the end with tabular figures, and long names wrap instead of widening the page.

A `.table` gets these from Openware stylesheet; give the header and the cells of a column of numbers `.table__number`. A table that runs edge to edge under a panel header adds negative inline margins of its panel's padding in the tool's own CSS.

Checksums and other codes use `font-mono`. A list without bullets sits in a well like the one above. Safari only reads a list as a list when its items show a marker, so give each item an invisible one:

```css
.merge-panel__files li::before {
	content: "\200B";
	position: absolute;
}
```

### Other people

In a document that several people have open, a tool shows what the others have selected and where they type ([platform.md](platform.md#working-together)). Set `--person` to the colour that `session.onPeople` gives, on an element around that person's marks:

```html
<div style="--person: #0b7285">
	<div class="other-frame" style="left: 40px; top: 60px; width: 200px; height: 90px">
		<span class="other-name">Grace</span>
	</div>
	<span class="other-text" style="left: 40px; top: 200px; width: 80px; height: 20px"></span>
	<span class="other-cursor" style="left: 120px; top: 200px; height: 20px">
		<span class="other-name">Grace</span>
	</span>
</div>
```

| Class | Is |
|---|---|
| `.other-frame` | The outline of an object that someone has selected |
| `.other-text` | A stretch of their selected text |
| `.other-cursor` | Their text cursor. The name on it fades after three seconds: set its animation's `currentTime` to 0 each time the cursor moves |
| `.other-name` | Their name, on the first of their frames or on the cursor |
| `.other-initial` | The initial of someone on a small picture of a page or slide |

The tool places each of them in its page, and they let the pointer through. Give the element around all of them `aria-hidden="true"`: the bar above the tool already says who is there.

### Empty states

Before there is anything to show, the workspace or section says so: a decorative icon, one short sentence in `text`, and a hint in `text-muted` that names the action that starts the work.

```tsx
<div class="empty-state">
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">...</svg>
	<p class="empty-state__title">No PDFs added yet.</p>
	<p>Add PDFs to merge them into one file.</p>
</div>
```

Openware stylesheet styles `.empty-state` and `.empty-state__title`.

### Slow work

Anything that takes more than a moment shows a `<progress>` element with an accessible name, and disables the button that started it. With a `value` the bar fills up to it. Without one the bar is indeterminate: a segment sweeps across it, and stands still in the middle when the person asks for less motion. Openware stylesheet draws every `progress` as a thin bar of this kind; the example puts one on the bottom edge of its panel header.

### Results and errors

Announce a result in an element with `role="status"` that is on the page before the result arrives, and an error in an element with `role="alert"` that appears when the error happens. A short message box is a `.notice`: `info` colours by default, `.notice--success`, `.notice--warning` and `.notice--danger` for the other outcomes. Openware stylesheet styles all four. A toast from `openware.ui.toast` is announced by the shell, so do not announce the same result twice.

```tsx
<Show when={state.error()}>
	{(message) => <p role="alert" class="notice notice--danger">{message()}</p>}
</Show>
```

Other panels in the same tool have their own status elements, so a test finds the status inside its own panel: `tool.getByRole("region", { name: "Merge PDFs" }).getByRole("status")`.

### Everything else

- **Spacing and corners.** Take padding, gaps and margins from `space-*`, corners from `radius-*`, and control heights from `control-height-*`.
- **Focus.** Every control shows a focus ring: Openware stylesheet draws `outline: 2px solid var(--openware-focus)` with `outline-offset: 2px` on `:focus-visible`, so keep it.
- **No assumed background.** The shell is dark, and token values can change in any release. Take every colour from a token, and never write a rule that only works on a dark or a light background.
- **Phone width.** Every screen works from 360px wide without scrolling sideways ([Phones](#phones)). Long names wrap with `overflow-wrap: anywhere`.
- **Icons.** Inline SVG icons use `fill="currentColor"` or `stroke="currentColor"` so they take the text colour, and `aria-hidden="true"` when text says the same. A button that shows only an icon needs an accessible name, such as `aria-label="Remove page"`.
- **Motion.** Time transitions with `duration-fast` or `duration` and `easing`, and only run them when the person allows motion:

```css
@media (prefers-reduced-motion: no-preference) {
	button {
		transition: background-color var(--openware-duration-fast) var(--openware-easing);
	}
}
```

- **Classes, not inline styles.** Keep styles in `main.css` and in the stylesheet next to each component. A `style` attribute is only for values computed at runtime, such as a width in pixels.

## Phones

A browser tool works on a phone as it does on a computer: every feature is there, and a finger can use it. Openware stylesheet and the SDK do most of it when the tool uses their parts. Below 720px wide, or 480px high for a phone on its side:

| Part | On a phone |
|---|---|
| `.menu-bar` | Hidden behind the Menu button, which opens it over the tool. A menu opens in place, under its name, and a submenu under its item. It closes once an item ran |
| `.toolbar` | One row that is swiped sideways. The Menu button stays at its start and `.toolbar__end`, such as Save, at its end |
| Every other `.menu__list` | A sheet at the bottom of the screen, also for a right-click menu |
| `dialog` | A sheet as wide as the screen and at most as high. One opened with `show()` takes at most half the height, so the work stays in view |
| `.side-panel` | Below the workspace. One the person opens and closes, with `.side-panel--closable`, covers the tool, so its header needs a Close button |

Where menus and dialogs lie is set with `!important`, so a place the tool works out for a wide window, such as next to the pointer, does no harm there.

On every touch screen, tablets too, buttons and inputs are 44px high, tooltips stay hidden, and **a long press sends `contextmenu`**, so a right-click menu opens without more code. Text being edited keeps the browser's own long press, which selects words. The SDK also keeps hover events from a finger (`pointerenter`, `mouseenter` and the ones that go with them), which a browser sends just before the tap: a submenu that opened then would move the list under the finger. A tool gets the tap alone, so whatever opens on hovering has to open on a click too.

All menus go in one menu bar, inside the toolbar or in a row of its own right above it:

```tsx
<header class="toolbar">
	<button type="button" class="menu-bar__open quiet" popovertarget="menus">{t("menu.open")}</button>
	<nav id="menus" class="menu-bar" popover aria-label={t("menu.bar")}>
		<div class="menu">...File...</div>
		<div class="menu">...Edit...</div>
	</nav>
	<div class="toolbar__group" role="toolbar" aria-label={t("toolbar.font")}>...</div>
	<button type="button" class="primary toolbar__end">{t("file.save")}</button>
</header>
```

The Menu button is named Menu, and is not shown in a wide window. What is left to the tool:

- **Give the work the room.** On a phone held upright, the document takes at least half of the tool's height. Keep the frame to the toolbar, the workspace and one short status row, and hide what a phone has no room for, such as a pane of thumbnails, behind a button.
- **Use the parts above** instead of rows, panels and popups of the tool's own, which wrap or run off the screen.
- **Never rely on hovering or on the keyboard alone.** Whatever a shortcut, a hover or a drag does is also in a menu or a button.
- **Let people pick several things.** There is no Ctrl or Shift to hold. A toggle button named Select Several makes each tap add to the selection or remove from it. Give it the class `.touch-only`, which hides it where there is a mouse.
- **Follow a finger.** Use pointer events, not mouse events, and put `touch-action: none` on what is dragged, such as a handle, so that the page does not scroll instead.

The [winner check](validation.md#on-a-phone) uses every control on a phone and measures whether the tool and its dialogs fit. To see it yourself, open the tool in a browser's device mode at 390 x 664, or run the default miner's `look`.

## Native tools

A native tool draws its own window with egui, so it takes no stylesheet. Its look and its controls come from the `openware-native` crate, `openware_native::ui` ([its guide](../packages/native-sdk/README.md#controls)), as a browser tool's come from Openware stylesheet. The frame is the same: a menu bar, toolbars, the workspace and, when needed, a side panel.

- **The theme.** Call `ui::install` once when the app is created. It applies the tokens of `packages/tool-sdk/styles/theme.json` in both themes, so a tool sets no colour, size or font of egui's itself.
- **The controls.** Menus, toolbars, buttons, dialogs, forms, number fields, sliders, dropdowns, checkboxes, tabs, notices and the rest come from `openware_native::ui`. Never build one of these from egui's widgets directly or from code of the tool's own: the library's control already has Openware's look, the role and name the acceptance tests find it by, and the keys a person expects. When you work on a part of the tool that still has a control of its own where the library has one, replace it.
- **The tool's own parts.** What only this tool has, such as a waveform, a timeline or a meter, the tool paints itself, in the tokens' colours through `ui::color(ui, "accent")`, never in a colour written out.

### Roles and names

The acceptance tests find a native tool's controls through the operating system's accessibility interface, by role and name, so every control a spec names needs both. A control of `openware_native::ui` has its role, and takes the name you give it: give it the name the spec lists. For a part the tool paints itself, set the AccessKit node:

```rust
ui.ctx().accesskit_node_builder(response.id, |node| {
    node.set_role(Role::Group);
    node.set_label("Clip Intro");
});
```

| Spec role | From `openware_native::ui` | AccessKit role, for a part of the tool's own |
|---|---|---|
| button | `button`, `primary_button`, `danger_button`, `toggle_button`, `icon_button`, `small_icon_button`, `toggle_icon_button`, `small_toggle_icon_button`, `menu`, `icon_menu` | `Button`; a toggle sets `toggled`, which tests read as pressed |
| menuitem, menuitemcheckbox, menuitemradio | `menu_item`, `submenu`, `check_item`, `radio_item` | `MenuItem`, `MenuItemCheckBox`, `MenuItemRadio` |
| textbox, spinbutton, slider | `text_field`, `Number`, `Slider` | `TextInput`, `SpinButton`, `Slider` |
| combobox, listbox, option | `dropdown`, `list` | `ComboBox`, `ListBox`, `ListBoxOption` |
| checkbox, radio | `checkbox`, `radio` | `CheckBox`, `RadioButton` |
| group, region | `group`, `region` | `Group`, `Region`; clips, labels and tracks are groups named as the spec shows |
| status, alert, dialog | `status`, `notice`, `dialog`, `message_dialog`, `window` | `Status`, `Alert`, `Dialog` |
| toolbar, tablist, tab, tabpanel | `toolbar`, `tabs`, `tab_panel` | `Toolbar`, `TabList`, `Tab`, `TabPanel` |

A status, readout, message dialog or alert keeps its spec name and carries the text it shows as its description, which `status`, `notice` and `message_dialog` do. File dialogs and audio devices come from `openware_native::files` and `openware_native::audio`, by the names the system gives them.

### Sizes and text in a native tool

A control is as wide as its text, and the library's are: a button's name is never broken or shortened, and a toolbar that does not fit moves to the next row. Lay controls out with egui's layouts (`ui.horizontal`, `ui.vertical`) and `ui::form`, and never put a control into a rectangle whose width you worked out by hand. Where room is short, as in a narrow track panel, make the panel wide enough for its controls or use an icon button, whose tooltip says what it does.

Nothing slow runs while a frame is drawn. Work that grows with the length of the audio, such as mixing, resampling, decoding a file or applying an effect, runs on another thread or in small pieces, and the interface shows that it is busy with `ui::progress`. Playback starts at once: send audio to the device as it is prepared, not after the whole of it is.

### Icons in a native tool

A native tool shows the same icons as a browser tool. They come from the `openware-native` crate ([its guide](../packages/native-sdk/README.md#icons)): the Lucide set, with a constant for each icon, such as `openware_native::icons::PLAY`. `ui::install` registers them. Never draw an icon with the painter, and never use a letter or a symbol of the text font in an icon's place.

An action is an icon button wherever it can be one, by the same rule as in a browser tool ([Icon buttons and tooltips](#icon-buttons-and-tooltips)): text is for menus, the buttons of dialogs and forms, a toolbar's one main action, an empty state's action, and an action no icon shows. A toggle is `ui::toggle_icon_button`. A crowded place, such as a track's panel or a clip's title bar, takes `ui::small_icon_button` and `ui::small_toggle_icon_button`, 24 pixels on each side. As in a browser tool, everything a panel holds shows at the size the panel opens with.

An icon button is `ui::icon_button`: a square button, 32 pixels on each side, with the icon at 20 pixels. Its accessible name is the action's name alone, and its tooltip is the name with the shortcut, as for a browser tool:

```rust
use openware_native::{icons, ui};

if ui::icon_button(ui, icons::PLAY, "Play", Some(&SPACE)).clicked() {
    // run transport.play
}
```

Use the icon people expect, as the browser tools do: `PLAY`, `PAUSE`, `SQUARE` to stop, `SKIP_BACK` and `SKIP_FORWARD`, `UNDO_2` and `REDO_2`, `ZOOM_IN` and `ZOOM_OUT`, `SCISSORS` to cut, `TRASH_2` to delete, `VOLUME_X` to mute, `HEADPHONES` to solo, `SLIDERS_HORIZONTAL` for effects or settings.

### Version and updates

Every native tool has the same two items at the end of its Help menu, and its spec lists their controls ([D52](decisions/0052-versions-and-in-app-updates.md)):

| Item | Opens |
|---|---|
| Check for Updates | Software Update: the installed version, the Update status, the Update channel (Stable or Preview), Check Now, and What's new with each later version's New and Fixed lists. Update and Restart is the dialog's primary button and is disabled until a version is offered; Open Download Page takes its place when the version cannot be installed in place |
| About | About: the tool's name and `Version` followed by `openware_native::version()` |

The check and the download run on a worker thread, with the status reading Checking for updates. and a progress bar named Download, so the window never freezes. A failure is an alert with the sentence the crate's error gives. Before restarting, the tool asks about unsaved changes as closing the window does.

## Where to start

`tests/example` is the reference implementation and passes every rule. It takes the page, the frame, buttons, the table, the well, the empty state and notices from Openware stylesheet and carries only its own rules: `src/main.css` makes each panel header a bar, `src/app/frame.css` places the toolbar's description and the panel headers, and each panel's stylesheet holds what belongs to that panel, such as the inspect panel's edge-to-edge table and the progress bar on its header. `pnpm structure new tool` writes a `src/main.tsx` with the `h1` directly in `<main>`, a short `src/main.css` that shows the tool's name as a bar across the top until the first feature replaces it with the frame, and an `index.html` that declares `<meta name="color-scheme" content="dark light">` so the page matches the shell before the theme arrives. `src/main.css` and each component stylesheet are limited to 200 lines, so put a feature's styles in the stylesheet next to its component.

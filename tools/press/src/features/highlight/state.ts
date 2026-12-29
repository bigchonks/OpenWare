import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice } from "../../model/arguments.ts";
import type { Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { selection } from "../../model/document.ts";
import { formatSelection, hasNoTextToFormat } from "../../model/format-text.ts";
import { endHighlighter, highlighter, setHighlighter } from "../../model/highlighter.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { endPainter, isSettled } from "../../model/painter.ts";
import { withoutProperties, withProperty } from "../../model/properties.ts";
import { isEmpty } from "../../model/selection.ts";
import { setBorderTool } from "../../model/table-pen.ts";
import type { TextFormatting } from "../../model/text-formatting.ts";
import { HIGHLIGHTS } from "../../model/text-look.ts";
import { element, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

const HIGHLIGHT = "text.highlight";
const STOP = "text.stop-highlighting";

const NO_COLOUR = "No Colour";

/** What w:highlight writes for each colour, by the names text.highlight takes, in the order of the menu. */
const COLOURS = {
	Yellow: "yellow",
	"Bright Green": "green",
	Turquoise: "cyan",
	Pink: "magenta",
	Blue: "blue",
	Red: "red",
	"Dark Blue": "darkBlue",
	Teal: "darkCyan",
	Green: "darkGreen",
	Violet: "darkMagenta",
	"Dark Red": "darkRed",
	"Dark Yellow": "darkYellow",
	"Grey -50%": "darkGray",
	"Grey -25%": "lightGray",
	Black: "black",
} as const;

type HighlightColour = keyof typeof COLOURS;
type HighlightChoice = HighlightColour | typeof NO_COLOUR;

const COLOUR_NAMES = Object.keys(COLOURS) as HighlightColour[];
const CHOICES: readonly HighlightChoice[] = [...COLOUR_NAMES, NO_COLOUR];

/** The colour that Text Highlight Colour applies at first. */
const FIRST_COLOUR = "Yellow";

/** The commands that select the text that the pen highlights. */
const SELECTING = new Set(["text.select", "select.unit", "table.select"]);

const [lastColour, setLastColour] = createSignal<HighlightChoice>(FIRST_COLOUR);

/** Starts a session with the pen off and the colour chosen before it forgotten. */
export function startHighlighter(): void {
	endHighlighter();
	setLastColour(FIRST_COLOUR);
}

/** Whether the highlighter pen is on. */
export function isHighlighting(): boolean {
	return highlighter() !== null;
}

/** Text's own properties with a highlight, or without one, whatever its styles say. */
function withHighlight({ own, styled }: TextFormatting, colour: HighlightChoice): XmlElement {
	if (colour !== NO_COLOUR) {
		return withProperty(own, element("w:highlight", { "w:val": COLOURS[colour] }));
	}
	if (styled.background === null) return withoutProperties(own, "w:highlight");
	return withProperty(own, element("w:highlight", { "w:val": "none" }));
}

/** Highlights the selected text, as one step of Undo. */
function highlightSelection(colour: HighlightChoice): void {
	formatSelection(t("highlight.colour"), (formatting) => withHighlight(formatting, colour));
}

/** Whether no text is selected, only a place in it. */
function isAtCursor(): boolean {
	const selected = selection();
	return selected.kind === "text" && isEmpty(selected);
}

const highlight: Command = {
	run(args) {
		const colour = choice(args, "colour", { choices: CHOICES, usual: lastColour() });
		setLastColour(colour);
		if (isAtCursor()) endPainter();
		else highlightSelection(colour);
		// A pen that is on goes on in the colour chosen last, which its button shows.
		if (!isAtCursor() && !isHighlighting()) return;
		setBorderTool(null);
		setHighlighter(colour);
	},
	disabled: hasNoTextToFormat,
	pressed: () => (isHighlighting() ? t("highlight.colour") : undefined),
};

const stopHighlighting: Command = {
	run: endHighlighter,
	disabled: () => !isHighlighting(),
};

/** Has the pen highlight the text that the command `id` has just selected. */
export function highlightAfter(id: string): void {
	if (!SELECTING.has(id) || !isHighlighting() || !isSettled()) return;
	if (!isAtCursor() && !hasNoTextToFormat()) highlightSelection(lastColour());
}

export const commands: Commands = {
	[HIGHLIGHT]: highlight,
	[STOP]: stopHighlighting,
};

/** The colour a highlight is drawn in, as #RRGGBB, or undefined for none. */
function shownColour(colour: HighlightChoice): string | undefined {
	return colour === NO_COLOUR ? undefined : HIGHLIGHTS[COLOURS[colour]];
}

/** An action that shows the colour it applies, or none where it takes the highlight away. */
function coloured(action: MenuAction, colour: HighlightChoice): MenuAction {
	const hex = shownColour(colour);
	return hex === undefined ? action : { ...action, colour: hex };
}

/** The button of the Font toolbar, the submenu of Format > Text and the keys, as the session's state has them now. */
export function highlightActions(session: HeadlessSession, state: CommandState) {
	const { plain, toggle } = commandActions(session, state);
	const apply = toggle(HIGHLIGHT, t("highlight.colour"), "Ctrl+Alt+H");
	const stop = plain(STOP, t("highlight.stop"));
	const putAway = () => void runCommand(session, STOP);
	const choose = (colour: HighlightChoice): MenuAction =>
		coloured(
			{
				label: t(`highlight.${colour}`),
				run: () => void runCommand(session, HIGHLIGHT, { colour }),
			},
			colour,
		);
	// Pressed while the pen is on, the button puts the pen away.
	const pressed = apply.checked ? { ...apply, run: putAway } : apply;
	const menu = {
		label: t("highlight.colour"),
		disabled: apply.disabled,
		submenu: [
			{ label: t("highlight.colours"), colours: COLOUR_NAMES.map(choose) },
			choose(NO_COLOUR),
			stop,
		],
	} satisfies MenuAction;
	const end: MenuAction = { ...stop, shortcuts: ["Escape"] };
	return {
		button: coloured(pressed, lastColour()),
		menu,
		keys: { apply: pressed, ...(apply.checked ? { end } : {}) },
	};
}

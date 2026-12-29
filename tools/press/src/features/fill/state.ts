import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { numberWithin, optionalText } from "../../model/arguments.ts";
import { chosenShapes } from "../../model/chosen-shapes.ts";
import { pickerColours } from "../../model/colour-picker.ts";
import { askColour } from "../../model/colour-request.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import type { Drawing } from "../../model/drawing.ts";
import { drawingColourElement } from "../../model/drawing-colour-element.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { recentColours, rememberColour } from "../../model/recent-colours.ts";
import { filledShape, solidColour, solidFill } from "../../model/shape-fill.ts";
import { CLEAR_FILL } from "../../model/shape-look.ts";
import { changeShapes, graphicOf } from "../../model/shape-text.ts";
import type { XmlElement } from "../../model/xml.ts";
import { sharedValues } from "../../shared/shared-values.ts";
import { t } from "../../text.ts";

const FILL = "shape.fill";
const NO_FILL = "shape.no-fill";

/** The colour that a solid fill starts with where a shape has none to keep. */
const FIRST_COLOUR = "Accent 1";

/** How much of what is behind it a fill lets through, in percent. */
export const TRANSPARENCIES = [0, 100] as const;

function takesNoFill(): boolean {
	return isReadOnly() || chosenShapes().length === 0;
}

// Filling

/** Gives each chosen shape a fill as one step of Undo, unless all have theirs already. */
function giveFill(name: string, fillOf: (drawing: Drawing) => XmlElement): void {
	const shapes = chosenShapes();
	const isChanged = shapes.some(({ drawing }) => {
		const graphic = graphicOf(drawing);
		return JSON.stringify(filledShape(graphic, fillOf(drawing))) !== JSON.stringify(graphic);
	});
	if (!isChanged) return;
	applyEdit({
		name,
		pack: changeShapes(currentDocument(), shapes, (graphic, drawing) =>
			filledShape(graphic, fillOf(drawing)),
		),
		selection: selection(),
		repeat: () => {
			if (!takesNoFill()) giveFill(name, fillOf);
		},
	});
}

/** A colour as an element of a drawing. Throws for a name that is none. */
function colourNamed(colour: string): XmlElement {
	const named = drawingColourElement(colour, currentDocument().looks.theme);
	if (named === undefined) throw new Error(t("problem.colour", { colour }));
	return named;
}

/** What the arguments ask for, undefined for what they leave out. */
function givenFill(args: Arguments) {
	const colour = optionalText(args, "colour");
	if (colour !== undefined) colourNamed(colour);
	const transparency = numberWithin(args.transparency, TRANSPARENCIES, t("problem.transparency"));
	return { colour, transparency };
}

function fill(args: Arguments): void {
	const { colour, transparency = 0 } = givenFill(args);
	giveFill(t("shapes.fill"), (drawing) => {
		const kept = colour === undefined && solidColour(drawing, currentDocument().looks.theme);
		return solidFill(kept || colourNamed(colour ?? FIRST_COLOUR), transparency);
	});
	if (colour?.startsWith("#")) rememberColour(colour);
}

function removeFill(): void {
	giveFill(t("fill.none"), () => CLEAR_FILL);
}

// What the interface shows

/** The fill of a shape as the Fill section shows it: its colour by the name that the command takes. */
function fillOf({ fill: { kind, colour } }: Drawing) {
	return {
		kind,
		colour: colour?.theme ?? colour?.hex ?? FIRST_COLOUR,
		transparency: colour?.transparency ?? 0,
	};
}

/** What the fills of the chosen shapes have in common, with null where they differ, or undefined where none is chosen. */
export function sharedFill() {
	const [first, ...others] = chosenShapes().map(({ drawing }) => fillOf(drawing));
	return first && sharedValues(first, others);
}

/** What the Colours dialog shows, with what is typed into it. */
function fillSettings(typed: Arguments) {
	const [first] = chosenShapes();
	const shown = first && fillOf(first.drawing);
	const given = givenFill(typed);
	return {
		colour: given.colour ?? shown?.colour ?? FIRST_COLOUR,
		transparency: given.transparency ?? shown?.transparency ?? 0,
	};
}

export const commands: Commands = {
	[FILL]: { run: fill, disabled: takesNoFill, dialog: fillSettings },
	[NO_FILL]: { run: removeFill, disabled: takesNoFill },
};

/** Fills the chosen shapes, each in its own colour where none is given. */
export function fillShapes(
	session: HeadlessSession,
	args: { readonly colour?: string; readonly transparency?: number },
): void {
	void runCommand(session, FILL, args);
}

export function clearShapes(session: HeadlessSession): void {
	void runCommand(session, NO_FILL);
}

/** Asks for any colour and transparency, starting from those of the first chosen shape. */
function askFill(session: HeadlessSession): void {
	const colour = chosenShapes()[0]?.drawing.fill.colour;
	const current = colour?.hex ?? "#FFFFFF";
	askColour({
		current,
		transparency: colour?.transparency ?? 0,
		choose(chosen, transparency) {
			// A colour of the theme that is left as it was goes on following the theme.
			const isKept = colour !== null && chosen === current;
			fillShapes(session, isKept ? { transparency } : { colour: chosen, transparency });
		},
	});
}

/** The colours of the user's own that were used last, as a group of the menu, or nothing before the first. */
function recentItems(choose: (colour: string) => void): MenuAction[] {
	const colours = recentColours().map((colour) => ({
		label: colour,
		colour,
		run: () => choose(colour),
	}));
	return colours.length === 0 ? [] : [{ label: t("colour.recent"), colours }];
}

/** The Shape Fill submenu of the Shape menu. Press has no pictures, gradients and textures to fill with yet. */
export function fillMenu(session: HeadlessSession, state: CommandState): MenuAction {
	const { plain } = commandActions(session, state);
	const choose = (colour: string) => fillShapes(session, { colour });
	const others = [t("fill.picture"), t("fill.gradient"), t("fill.texture")];
	return {
		...plain(FILL, t("shapes.fill")),
		get submenu() {
			return [
				...pickerColours(currentDocument().looks.theme, choose),
				...recentItems(choose),
				plain(NO_FILL, t("fill.none")),
				{ label: t("fill.more"), run: () => askFill(session) },
				...others.map((label) => ({ label, disabled: true })),
			];
		},
	};
}

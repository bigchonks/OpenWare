import { t } from "../text.ts";
import { choice, optionalFlag, optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { currentDocument } from "./document.ts";
import { fontName } from "./font-name.ts";
import { LEAST_SIZE, MOST_SIZE } from "./font-sizes.ts";
import { faceFor } from "./fonts.ts";
import { selectedParagraphs } from "./format-paragraphs.ts";
import { withProperty } from "./properties.ts";
import { currentLayout } from "./state.ts";
import { colourElement, colourHex } from "./text-colour.ts";
import { switchElement, withFont, withSize } from "./text-properties.ts";
import type { XmlElement } from "./xml.ts";

/** The size the preview draws a label at beside no text, in points. */
const USUAL_SIZE = 12;

/** How a bullet or number sits at its position. */
export const ALIGNMENTS = ["Left", "Centred", "Right"] as const;

export type LabelAlignment = (typeof ALIGNMENTS)[number];

/** What a w:lvlJc writes for each alignment. */
const WRITTEN_ALIGNMENTS: Readonly<Record<LabelAlignment, string>> = {
	Left: "left",
	Centred: "center",
	Right: "right",
};

/** The alignment that arguments name, or `usual` when it is left out. */
export function labelAlignment(args: Arguments, usual: LabelAlignment): LabelAlignment {
	return choice(args, "alignment", { choices: ALIGNMENTS, usual });
}

/** What Font sets for a bullet or number alone; what is left out follows the text. */
export interface LabelFormat {
	readonly font?: string | undefined;
	readonly colour?: string | undefined;
	readonly size?: number | undefined;
	readonly bold?: boolean | undefined;
	readonly italic?: boolean | undefined;
}

function sizeArgument({ size }: Arguments): number | undefined {
	if (size === undefined) return undefined;
	if (typeof size === "number" && size >= LEAST_SIZE && size <= MOST_SIZE) {
		return Math.round(size * 2) / 2;
	}
	throw new Error(t("problem.number-between", { least: LEAST_SIZE, most: MOST_SIZE }));
}

/** The formatting of a label that an argument holds. Throws when any of it is none. */
export function labelFormat(args: Arguments, name: string): LabelFormat {
	const format = args[name] ?? {};
	if (args[name] === null || typeof format !== "object" || Array.isArray(format)) {
		throw new Error(t("problem.object", { name }));
	}
	const given: Arguments = { ...format };
	const colour = optionalText(given, "colour");
	const { theme } = currentDocument().looks;
	if (colour !== undefined && colourElement(colour, theme) === undefined) {
		throw new Error(t("problem.colour", { colour }));
	}
	return {
		font: fontName(given),
		colour,
		size: sizeArgument(given),
		bold: optionalFlag(given, "bold"),
		italic: optionalFlag(given, "italic"),
	};
}

/** The elements that switch bold or italic on or off, for complex scripts too, or none when it is left out. */
function switched(name: "w:b" | "w:i", on: boolean | undefined): XmlElement[] {
	return on === undefined ? [] : [switchElement(name, on), switchElement(`${name}Cs`, on)];
}

/** A label's character properties, a w:rPr, with what Font sets for it. */
export function withLabelFormat(
	look: XmlElement,
	{ font, colour, size, bold, italic }: LabelFormat,
): XmlElement {
	const { theme } = currentDocument().looks;
	const coloured = colour === undefined ? undefined : colourElement(colour, theme);
	const named = font === undefined ? look : withFont({ own: look }, font);
	const set = [
		...switched("w:b", bold),
		...switched("w:i", italic),
		...(coloured === undefined ? [] : [coloured]),
	].reduce(withProperty, named);
	return size === undefined ? set : withSize({ own: set }, size);
}

/** What a preview draws a label on and in: the document's paper, and the look of the text it is beside. */
export function previewPaper() {
	const { looks } = currentDocument();
	const [block] = selectedParagraphs();
	const mark = block && looks.paragraph(block).mark;
	return {
		background: currentLayout().pages[0]?.paper.background,
		font: shownFont(mark?.font ?? ""),
		size: mark?.size ?? USUAL_SIZE,
		colour: mark?.colour.hex ?? colourHex("Automatic", looks.theme),
	};
}

/** The font that text in a font of that name is drawn with. */
export function shownFont(font: string): string {
	return faceFor({ font, bold: false, italic: false }).family;
}

/** What a level of a list gets of a label's formatting and alignment, over the look it has. */
export function labelParts(look: XmlElement, format: LabelFormat, alignment: LabelAlignment) {
	return { look: withLabelFormat(look, format), align: WRITTEN_ALIGNMENTS[alignment] };
}

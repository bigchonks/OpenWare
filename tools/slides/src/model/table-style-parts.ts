import { schemeColour } from "./shape-style.ts";
import { element, type XmlElement } from "./xml.ts";

/** The lines that a part of a table style can give, in the order Office Open XML wants them. */
const SIDES = ["left", "right", "top", "bottom", "insideH", "insideV"] as const;

type LineSide = (typeof SIDES)[number];

/** The lines of a part of a table style: an a:ln or an a:lnRef for each side that has one. */
type PartLines = Partial<Readonly<Record<LineSide, XmlElement>>>;

/** What a part of a table style gives the cells in it. What is left out stays as the parts around it give it. */
export interface PartDesign {
	/** The scheme colour of its text. */
	readonly text?: string;
	readonly isBold?: boolean;
	readonly lines?: PartLines;
	/** An a:fill or an a:fillRef. */
	readonly fill?: XmlElement;
}

/** The widths of the lines of table styles, in EMU. */
export const LINE_WIDTHS = { thin: 12_700, medium: 25_400, thick: 38_100, double: 50_800 } as const;

/** A line of a table style in a scheme colour. */
export function styleLine(colour: string, width: keyof typeof LINE_WIDTHS = "thin"): XmlElement {
	const attributes = { w: LINE_WIDTHS[width], cmpd: width === "double" ? "dbl" : "sng" };
	return element("a:ln", attributes, [element("a:solidFill", {}, [schemeColour(colour)])]);
}

/** A line as the theme draws its lines of an index, in a colour. */
export function themeLine(index: number, colour: XmlElement): XmlElement {
	return element("a:lnRef", { idx: index }, [colour]);
}

/** What takes away a line that the parts around would give. */
export const NO_LINE = element("a:ln", {}, [element("a:noFill")]);

/** What takes away a fill that the parts around would give. */
export const NO_PART_FILL = element("a:fill", {}, [element("a:noFill")]);

/** A fill in a scheme colour, made paler or darker by a share of 100,000, such as a tint. */
export function partFill(
	colour: string,
	change?: "tint" | "shade" | "alpha",
	share?: number,
): XmlElement {
	const changes = change === undefined ? [] : [element(`a:${change}`, { val: share })];
	const paint = element("a:schemeClr", { val: colour }, changes);
	return element("a:fill", {}, [element("a:solidFill", {}, [paint])]);
}

/** The same line around a part. */
export function linesAround(line: XmlElement): PartLines {
	return { left: line, right: line, top: line, bottom: line };
}

/** The same line between the cells of a part. */
export function linesInside(line: XmlElement): PartLines {
	return { insideH: line, insideV: line };
}

function partText({ text, isBold }: PartDesign): XmlElement[] {
	if (text === undefined && isBold === undefined) return [];
	const colour =
		text === undefined ? [] : [element("a:fontRef", { idx: "minor" }), schemeColour(text)];
	return [element("a:tcTxStyle", { b: isBold ? "on" : undefined }, colour)];
}

/** The element of a part of a table style, such as firstRow. */
export function stylePart(name: string, design: PartDesign): XmlElement {
	const lines = SIDES.flatMap((side) => {
		const line = design.lines?.[side];
		return line === undefined ? [] : [element(`a:${side}`, {}, [line])];
	});
	const fill = design.fill === undefined ? [] : [design.fill];
	const style = element("a:tcStyle", {}, [element("a:tcBdr", {}, lines), ...fill]);
	return element(`a:${name}`, {}, [...partText(design), style]);
}

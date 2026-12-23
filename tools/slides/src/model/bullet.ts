import type { SlidesColour } from "@openware/tool-sdk/headless";
import { colourInside, type DrawingContext } from "./colour.ts";
import { imageOf } from "./fill.ts";
import { fontName } from "./theme.ts";
import { childElements, numberAttribute, type XmlElement } from "./xml.ts";

/** The names of the elements of a:pPr that make a bullet or number, by what they say of it. Only one of each applies. */
export const BULLET_PARTS: Readonly<
	Record<"mark" | "font" | "colour" | "size", readonly string[]>
> = {
	mark: ["a:buNone", "a:buAutoNum", "a:buChar", "a:buBlip"],
	font: ["a:buFontTx", "a:buFont"],
	colour: ["a:buClrTx", "a:buClr"],
	size: ["a:buSzTx", "a:buSzPct", "a:buSzPts"],
};

/** What a paragraph has before its text, and how it is drawn. */
export interface DrawnBullet {
	/** The element that says what it is, such as a:buChar; undefined or a:buNone for nothing. */
	readonly mark: XmlElement | undefined;
	/** The font of its character or number; null for the text's. */
	readonly font: string | null;
	/** Null for the text's colour. */
	readonly colour: SlidesColour | null;
	/** Its size: a percentage of the text's, or points. */
	readonly size: { readonly unit: "percent" | "points"; readonly value: number };
	/** The path of the image of a picture bullet. */
	readonly image: string | null;
}

/** Whether a paragraph has a bullet, a character or a picture, or a number. */
export function listKind({ mark }: Pick<DrawnBullet, "mark">): "bullet" | "number" | "none" {
	if (mark?.name === "a:buAutoNum") return "number";
	return mark?.name === "a:buChar" || mark?.name === "a:buBlip" ? "bullet" : "none";
}

function readSize(size: XmlElement | undefined): DrawnBullet["size"] {
	if (size?.name === "a:buSzPts") {
		return { unit: "points", value: numberAttribute(size, "val", 1800) / 100 };
	}
	return { unit: "percent", value: numberAttribute(size, "val", 100_000) / 1000 };
}

/** The bullet or number that a paragraph's own properties give it over the inherited ones, the closest of which come first. */
export function readBullet(
	own: XmlElement | undefined,
	inherited: readonly XmlElement[],
	context: DrawingContext,
): DrawnBullet {
	const elements = [...childElements(own), ...inherited.flatMap(childElements)];
	const find = (part: keyof typeof BULLET_PARTS) =>
		elements.find((each) => BULLET_PARTS[part].includes(each.name));
	const mark = find("mark");
	const typeface = find("font")?.attributes.typeface;
	// An inherited picture belongs to the layout's or master's part, whose images the slide does not know.
	const isOwn = mark !== undefined && childElements(own).includes(mark);
	return {
		mark,
		font: typeface === undefined ? null : fontName(typeface, context.theme),
		colour: colourInside(find("colour"), context) ?? null,
		size: readSize(find("size")),
		image: isOwn && mark.name === "a:buBlip" ? imageOf(mark, context) : null,
	};
}

import { find, numberAt, type XmlElement } from "./xml.ts";

// What DrawingML says of a drawing's look, the same in every Office file: colours, fills, lines
// and style references, read from its elements.

const EMU_PER_POINT = 12_700;

/** A colour element: a:schemeClr (kind scheme, value accent1), a:srgbClr (rgb, value 2563EB), a:sysClr, a:prstClr and so on. */
export interface DrawingColour {
	readonly kind: "scheme" | "rgb" | "system" | "preset" | "hsl" | "scrgb";
	/** The scheme or preset name, the RGB value in upper case, or a system colour's last colour (lastClr). */
	readonly value: string;
	/** Its modifiers by element name without the prefix, such as {lumMod: 60000, lumOff: 40000, alpha: 75000}. */
	readonly mods: Readonly<Record<string, number>>;
}

export interface DrawingFill {
	/** a:noFill, a:solidFill, a:gradFill, a:blipFill, a:pattFill or a:grpFill. */
	readonly kind: "none" | "solid" | "gradient" | "picture" | "pattern" | "group";
	/** A solid fill's colour; null for the other kinds. */
	readonly colour: DrawingColour | null;
	readonly xml: XmlElement;
}

export interface DrawingLine {
	/** w in points, or null when the line has none. */
	readonly width: number | null;
	/** Its own fill, such as a:noFill or a:solidFill, or null when it has none. */
	readonly fill: DrawingFill | null;
	/** a:prstDash's val, such as solid or lgDashDot, or null. */
	readonly dash: string | null;
	readonly xml: XmlElement;
}

/** A p:style reference: its idx and the colour it is on. */
export interface DrawingStyleRef {
	readonly index: string;
	readonly colour: DrawingColour | null;
}

const COLOURS: Record<string, DrawingColour["kind"]> = {
	"a:schemeClr": "scheme",
	"a:srgbClr": "rgb",
	"a:sysClr": "system",
	"a:prstClr": "preset",
	"a:hslClr": "hsl",
	"a:scrgbClr": "scrgb",
};
const FILLS: Record<string, DrawingFill["kind"]> = {
	"a:noFill": "none",
	"a:solidFill": "solid",
	"a:gradFill": "gradient",
	"a:blipFill": "picture",
	"a:pattFill": "pattern",
	"a:grpFill": "group",
};

/** The colour `element` holds as its first colour child. */
export function colourIn(element: XmlElement | undefined): DrawingColour | null {
	const found = element?.children.find((child) => COLOURS[child.name] !== undefined);
	if (found === undefined) return null;
	const kind = COLOURS[found.name] ?? "rgb";
	const value = found.attributes.lastClr ?? found.attributes.val ?? "";
	const mods = Object.fromEntries(
		found.children.map((mod) => [mod.name.replace(/^a:/, ""), numberAt(mod, "val") ?? 0]),
	);
	return { kind, value: kind === "rgb" || kind === "system" ? value.toUpperCase() : value, mods };
}

/** The fill `element` holds as one of its children, such as a:solidFill in p:spPr. */
export function fillIn(element: XmlElement | undefined): DrawingFill | null {
	const found = element?.children.find((child) => FILLS[child.name] !== undefined);
	if (found === undefined) return null;
	const kind = FILLS[found.name] ?? "none";
	return { kind, colour: kind === "solid" ? colourIn(found) : null, xml: found };
}

/** The a:ln `properties` holds, or null. */
export function lineIn(properties: XmlElement | undefined): DrawingLine | null {
	const line = find(properties, "a:ln");
	if (line === undefined) return null;
	const width = numberAt(line, "w");
	return {
		width: width === undefined ? null : width / EMU_PER_POINT,
		fill: fillIn(line),
		dash: find(line, "a:prstDash")?.attributes.val ?? null,
		xml: line,
	};
}

/** The style reference named `name`, such as a:lnRef, of a p:style or wps:style. */
export function styleRef(style: XmlElement | undefined, name: string): DrawingStyleRef | null {
	const found = find(style, name);
	return found === undefined
		? null
		: { index: found.attributes.idx ?? "", colour: colourIn(found) };
}

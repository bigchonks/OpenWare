import { drawingColourElement } from "./drawing-colour-element.ts";
import type { Theme } from "./theme.ts";
import { childElements, element, withChildren, type XmlElement, xmlText } from "./xml.ts";

/** The recolour of a picture that shows its own colours. */
export const NO_RECOLOUR = "No Recolour";

/** The recolour of a picture in the shades of a colour that is chosen for it. */
export const VARIATIONS = "More Variations";

const ACCENTS = ["Accent 1", "Accent 2", "Accent 3", "Accent 4", "Accent 5", "Accent 6"] as const;

/** The theme colours that pictures are recoloured in, with black for their dark parts or white for their light ones. */
export const DARK_COLOURS = ["Text 2", ...ACCENTS] as const;
export const LIGHT_COLOURS = ["Background 2", ...ACCENTS] as const;

/** The elements of an a:blip that recolour its image. */
export const RECOLOUR_ELEMENTS: readonly string[] = [
	"a:grayscl",
	"a:biLevel",
	"a:lum",
	"a:duotone",
];

/** The recolours that need no colour of the theme. */
const PLAIN = {
	Greyscale: element("a:grayscl"),
	Sepia: element("a:duotone", {}, [
		element("a:prstClr", { val: "black" }),
		element("a:srgbClr", { val: "D9C3A5" }, [
			element("a:tint", { val: 50_000 }),
			element("a:satMod", { val: 180_000 }),
		]),
	]),
	Washout: element("a:lum", { bright: 70_000, contrast: -70_000 }),
	"Black and White: 25%": element("a:biLevel", { thresh: 25_000 }),
	"Black and White: 50%": element("a:biLevel", { thresh: 50_000 }),
	"Black and White: 75%": element("a:biLevel", { thresh: 75_000 }),
} as const;

export type PlainRecolour = keyof typeof PLAIN;

export const PLAIN_RECOLOURS = Object.keys(PLAIN) as PlainRecolour[];

/** The names of all recolours but the one with a colour of its own. */
export const RECOLOURS: readonly string[] = [
	NO_RECOLOUR,
	...PLAIN_RECOLOURS,
	...DARK_COLOURS.map((colour) => `${colour} Dark`),
	...LIGHT_COLOURS.map((colour) => `${colour} Light`),
];

function isPlain(name: string): name is PlainRecolour {
	return Object.hasOwn(PLAIN, name);
}

function adjusted(colour: XmlElement, adjustments: Readonly<Record<string, number>>): XmlElement {
	const added = Object.entries(adjustments).map(([name, val]) => element(name, { val }));
	return withChildren(colour, [...childElements(colour), ...added]);
}

/** The shades from black to a pale tone of a colour. */
function darkShades(colour: XmlElement): XmlElement {
	const pale = adjusted(colour, { "a:tint": 45_000, "a:satMod": 400_000 });
	return element("a:duotone", {}, [element("a:prstClr", { val: "black" }), pale]);
}

/** The shades from a deep tone of a colour to white. */
function lightShades(colour: XmlElement): XmlElement {
	const deep = adjusted(colour, { "a:shade": 45_000, "a:satMod": 135_000 });
	return element("a:duotone", {}, [deep, element("a:prstClr", { val: "white" })]);
}

/** The element that recolours an image in the shades of a colour, by the colour's name, or undefined for no colour. */
export function variationElement(colour: string, theme: Theme): XmlElement | undefined {
	const own = drawingColourElement(colour, theme);
	return own && darkShades(own);
}

/** The element that a recolour's name stands for, or undefined for one that recolours nothing. */
export function recolourElement(name: string, theme: Theme): XmlElement | undefined {
	if (isPlain(name)) return PLAIN[name];
	const [, colour = "", tone] = /^(.+) (Dark|Light)$/.exec(name) ?? [];
	const own = tone === undefined ? undefined : drawingColourElement(colour, theme);
	return own && (tone === "Dark" ? darkShades(own) : lightShades(own));
}

/** The name of the recolour that an element of an a:blip gives, where that is none of those with a name the one with a colour of its own. */
export function recolourName(own: XmlElement | undefined, theme: Theme): string {
	if (own === undefined) return NO_RECOLOUR;
	const isOwn = (name: string) => {
		const known = recolourElement(name, theme);
		return known !== undefined && xmlText(known) === xmlText(own);
	};
	return RECOLOURS.find(isOwn) ?? VARIATIONS;
}

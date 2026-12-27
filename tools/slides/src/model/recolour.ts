import { colourInside, type DrawingContext } from "./colour.ts";
import { THEME_COLOURS } from "./named-colour.ts";
import {
	childElements,
	element,
	isSameElement,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** How a picture's colours are replaced. Shares go from 0 to 1, or from -1 where they can darken. */
export type Recolour =
	| { readonly kind: "greyscale" }
	/** White from a brightness on, and black below it. */
	| { readonly kind: "black-and-white"; readonly threshold: number }
	| { readonly kind: "washout"; readonly brightness: number; readonly contrast: number }
	/** Black becomes one colour, white another and what is between them a mix of the two, each as #RRGGBB. */
	| { readonly kind: "two-colours"; readonly dark: string; readonly light: string };

const UNITS = 100_000;

function shareOf(effect: XmlElement, name: string, usual: number): number {
	return Math.max(-1, Math.min(1, numberAttribute(effect, name, usual * UNITS) / UNITS));
}

function readTwoColours(effect: XmlElement, context: DrawingContext): Recolour | null {
	const [dark, light] = childElements(effect).map((colour) =>
		colourInside(withChildren(effect, [colour]), context),
	);
	if (dark === undefined || light === undefined) return null;
	return { kind: "two-colours", dark: dark.hex, light: light.hex };
}

/** What reads each element of an a:blip that recolours its image. */
const READERS: Readonly<
	Record<string, (effect: XmlElement, context: DrawingContext) => Recolour | null>
> = {
	"a:grayscl": () => ({ kind: "greyscale" }),
	"a:biLevel": (effect) => ({
		kind: "black-and-white",
		threshold: shareOf(effect, "thresh", 0.5),
	}),
	"a:lum": (effect) => ({
		kind: "washout",
		brightness: shareOf(effect, "bright", 0),
		contrast: shareOf(effect, "contrast", 0),
	}),
	"a:duotone": readTwoColours,
};

/** The names of the elements of an a:blip that recolour its image. */
export const RECOLOUR_ELEMENTS: readonly string[] = Object.keys(READERS);

/** The element of an a:blip that recolours its image, or undefined where none does. */
function recolourElement(blip: XmlElement | undefined): XmlElement | undefined {
	return childElements(blip).find(({ name }) => RECOLOUR_ELEMENTS.includes(name));
}

export function readRecolour(
	blip: XmlElement | undefined,
	context: DrawingContext,
): Recolour | null {
	const effect = recolourElement(blip);
	return effect === undefined ? null : (READERS[effect.name]?.(effect, context) ?? null);
}

/** A colour's element with a:tint or a:shade and a:satMod added, as PowerPoint makes the colours of its variations. */
function toned(colour: XmlElement, tone: "a:tint" | "a:shade", saturation: number): XmlElement {
	return withChildren(colour, [
		...colour.children,
		element(tone, { val: 45_000 }),
		element("a:satMod", { val: saturation }),
	]);
}

const BLACK = element("a:prstClr", { val: "black" });
const WHITE = element("a:prstClr", { val: "white" });

/** The recolour that takes a picture from black to the shades of a colour. */
export function darkVariation(colour: XmlElement): XmlElement {
	return element("a:duotone", {}, [BLACK, toned(colour, "a:tint", 400_000)]);
}

/** The recolour that takes a picture from the shades of a colour to white. */
function lightVariation(colour: XmlElement): XmlElement {
	return element("a:duotone", {}, [toned(colour, "a:shade", 135_000), WHITE]);
}

const SEPIA = element("a:duotone", {}, [
	BLACK,
	element("a:srgbClr", { val: "D9C3A5" }, [
		element("a:tint", { val: 50_000 }),
		element("a:satMod", { val: 180_000 }),
	]),
]);

type ThemeColour = keyof typeof THEME_COLOURS;

/** A recolour that the gallery offers. */
export interface RecolourChoice {
	/** The name that commands take. */
	readonly name: string;
	/** What it does, for its label: something of its own, black and white from a brightness on in percent, or the variation of a theme colour. */
	readonly look:
		| { readonly kind: "none" | "greyscale" | "sepia" | "washout" }
		| { readonly kind: "black-and-white"; readonly percent: number }
		| { readonly kind: "dark" | "light"; readonly colour: ThemeColour };
	/** The element that recolours the image, or null for none. */
	readonly element: XmlElement | null;
}

const ACCENTS = [
	"Accent 1",
	"Accent 2",
	"Accent 3",
	"Accent 4",
	"Accent 5",
	"Accent 6",
] as const satisfies readonly ThemeColour[];

function blackAndWhite(percent: number): RecolourChoice {
	return {
		name: `Black and White: ${percent}%`,
		look: { kind: "black-and-white", percent },
		element: element("a:biLevel", { thresh: percent * 1000 }),
	};
}

function variation(kind: "dark" | "light", colour: ThemeColour): RecolourChoice {
	const scheme = element("a:schemeClr", { val: THEME_COLOURS[colour].scheme });
	const isDark = kind === "dark";
	return {
		name: `${colour} ${isDark ? "Dark" : "Light"}`,
		look: { kind, colour },
		element: isDark ? darkVariation(scheme) : lightVariation(scheme),
	};
}

/** The recolours that the gallery offers, row by row. */
export const RECOLOURS: readonly (readonly RecolourChoice[])[] = [
	[
		{ name: "No Recolour", look: { kind: "none" }, element: null },
		{ name: "Greyscale", look: { kind: "greyscale" }, element: element("a:grayscl") },
		{ name: "Sepia", look: { kind: "sepia" }, element: SEPIA },
		{
			name: "Washout",
			look: { kind: "washout" },
			element: element("a:lum", { bright: 70_000, contrast: -70_000 }),
		},
		...[25, 50, 75].map(blackAndWhite),
	],
	(["Text 2", ...ACCENTS] as const).map((colour) => variation("dark", colour)),
	(["Background 2", ...ACCENTS] as const).map((colour) => variation("light", colour)),
];

/** The name of the gallery's recolour that an a:blip has, or undefined where it has another. */
export function recolourName(blip: XmlElement | undefined): string | undefined {
	const effect = recolourElement(blip) ?? null;
	const isShown = ({ element: offered }: RecolourChoice) =>
		offered === null || effect === null ? offered === effect : isSameElement(offered, effect);
	return RECOLOURS.flat().find(isShown)?.name;
}

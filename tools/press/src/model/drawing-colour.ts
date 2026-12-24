import type { PressColour } from "@openware/tool-sdk/headless";
import { adjustHsl, hexOf, mixLinear, type Rgb, rgbFromHsl, rgbOf } from "./colour-maths.ts";
import { isSchemeColour, SCHEME_COLOURS, type Theme } from "./theme.ts";
import { childElements, numberAttribute, type XmlElement } from "./xml.ts";

/** A colour as the state tells it, with how much shows through it in per cent. */
export interface DrawnColour extends PressColour {
	readonly transparency: number;
}

/** What drawings are read against: the theme, the colour map, the part's images and links, and the colour a style passes on. */
export interface DrawingContext {
	readonly theme: Theme;
	/** The scheme colour each name such as bg1 or tx1 stands for. */
	readonly map: Readonly<Record<string, string>>;
	/** The paths of the part's images by their relationship ids. */
	readonly images: ReadonlyMap<string, string>;
	/** Where the part's links lead by their relationship ids. */
	readonly links: ReadonlyMap<string, string>;
	/** The colour that phClr stands for inside a theme's formats. */
	readonly passed?: DrawnColour | undefined;
}

const BLACK: DrawnColour = { hex: "#000000", theme: null, transparency: 0 };

/** The scheme colours as the colour picker names them. */
const PICKER_NAMES: Readonly<Record<string, string>> = {
	bg1: "Background 1",
	lt1: "Background 1",
	tx1: "Text 1",
	dk1: "Text 1",
	bg2: "Background 2",
	lt2: "Background 2",
	tx2: "Text 2",
	dk2: "Text 2",
	accent1: "Accent 1",
	accent2: "Accent 2",
	accent3: "Accent 3",
	accent4: "Accent 4",
	accent5: "Accent 5",
	accent6: "Accent 6",
	hlink: "Hyperlink",
	folHlink: "Followed Hyperlink",
};

/** The preset colours files name most, as RRGGBB. */
const PRESETS: Readonly<Record<string, string>> = {
	black: "000000",
	white: "FFFFFF",
	red: "FF0000",
	green: "008000",
	lime: "00FF00",
	blue: "0000FF",
	yellow: "FFFF00",
	cyan: "00FFFF",
	magenta: "FF00FF",
	orange: "FFA500",
	purple: "800080",
	gray: "808080",
	grey: "808080",
	silver: "C0C0C0",
	navy: "000080",
	teal: "008080",
	maroon: "800000",
	olive: "808000",
	brown: "A52A2A",
	pink: "FFC0CB",
};

/** A length of 100,000ths as a share from 0 to 1. */
function share(colour: XmlElement, name = "val", fallback = 100_000): number {
	return numberAttribute(colour, name, fallback) / 100_000;
}

function hslColour(colour: XmlElement): string {
	const hue = numberAttribute(colour, "hue", 0) / 60_000;
	return hexOf(rgbFromHsl([hue, share(colour, "sat", 0), share(colour, "lum", 0)]));
}

function schemeColour(name: string, context: DrawingContext): DrawnColour {
	if (name === "phClr") return context.passed ?? BLACK;
	const mapped = context.map[name] ?? name;
	const hex = isSchemeColour(mapped) ? context.theme.colours[SCHEME_COLOURS[mapped]] : BLACK.hex;
	return { hex, theme: PICKER_NAMES[name] ?? null, transparency: 0 };
}

/** A colour element's colour before its adjustments. */
function baseColour(colour: XmlElement, context: DrawingContext): DrawnColour {
	const value = colour.attributes.val ?? "";
	const own = (hex: string) => ({ ...BLACK, hex: hexOf(rgbOf(hex)) });
	switch (colour.name) {
		case "a:schemeClr":
			return schemeColour(value, context);
		case "a:srgbClr":
			return own(value);
		case "a:sysClr":
			return own(colour.attributes.lastClr ?? (value === "window" ? "FFFFFF" : "000000"));
		case "a:prstClr":
			return own(PRESETS[value] ?? "000000");
		case "a:hslClr":
			return own(hslColour(colour));
		case "a:scrgbClr":
			return own(hexOf([share(colour, "r", 0), share(colour, "g", 0), share(colour, "b", 0)]));
		default:
			return BLACK;
	}
}

/** How each adjustment changes a colour, by its element's name and its value from 0 to 1. */
const ADJUSTMENTS: Readonly<Record<string, (colour: Rgb, value: number) => Rgb>> = {
	"a:lumMod": (colour, factor) => adjustHsl(colour, 2, { factor }),
	"a:lumOff": (colour, offset) => adjustHsl(colour, 2, { offset }),
	"a:satMod": (colour, factor) => adjustHsl(colour, 1, { factor }),
	"a:satOff": (colour, offset) => adjustHsl(colour, 1, { offset }),
	"a:hueMod": (colour, factor) => adjustHsl(colour, 0, { factor }),
	"a:tint": (colour, value) => mixLinear(colour, value, 1),
	"a:shade": (colour, value) => mixLinear(colour, value, 0),
	"a:inv": ([red, green, blue]) => [1 - red, 1 - green, 1 - blue],
};

function adjustedTransparency(transparency: number, adjustment: XmlElement): number {
	const value = share(adjustment);
	const opacity = 1 - transparency / 100;
	const changed = {
		"a:alpha": value,
		"a:alphaMod": opacity * value,
		"a:alphaOff": opacity + value,
	}[adjustment.name];
	const kept = Math.min(1, Math.max(0, changed ?? opacity));
	return Math.round((1 - kept) * 100_000) / 1000;
}

/** A theme colour's name with its variation, such as Accent 2, Lighter 40%. */
function variationName(name: string | null, adjustments: readonly XmlElement[]): string | null {
	const find = (kind: string) => adjustments.find((each) => each.name === kind);
	const [factor, offset] = [find("a:lumMod"), find("a:lumOff")];
	if (name === null || (factor === undefined && offset === undefined)) return name;
	if (offset !== undefined) return `${name}, Lighter ${Math.round(share(offset) * 100)}%`;
	const darker = factor === undefined ? 0 : 1 - share(factor);
	return darker > 0 ? `${name}, Darker ${Math.round(darker * 100)}%` : name;
}

/** The colour a colour element, such as a:schemeClr, gives with its adjustments. */
function readColour(colour: XmlElement, context: DrawingContext): DrawnColour {
	const base = baseColour(colour, context);
	const adjustments = childElements(colour);
	const adjusted = adjustments.reduce<Rgb>(
		(current, each) => ADJUSTMENTS[each.name]?.(current, share(each)) ?? current,
		rgbOf(base.hex),
	);
	return {
		hex: hexOf(adjusted),
		theme: variationName(base.theme, adjustments),
		transparency: adjustments.reduce(adjustedTransparency, base.transparency),
	};
}

/** The colour inside an element that holds one, such as a:solidFill or a:fillRef, or undefined when it holds none. */
export function colourInside(
	parent: XmlElement | undefined,
	context: DrawingContext,
): DrawnColour | undefined {
	const [colour] = childElements(parent);
	return colour === undefined ? undefined : readColour(colour, context);
}

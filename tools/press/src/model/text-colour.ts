import { hslOf, rgbOf } from "./colour-maths.ts";
import type { Theme } from "./theme.ts";
import { themeColour, themeColourId } from "./written-colour.ts";
import { element, type XmlElement } from "./xml.ts";

/** The standard colours of the colour picker, by the names commands take. */
export const STANDARD_COLOURS = {
	"Dark Red": "#C00000",
	Red: "#FF0000",
	Orange: "#FFC000",
	Yellow: "#FFFF00",
	"Light Green": "#92D050",
	Green: "#00B050",
	"Light Blue": "#00B0F0",
	Blue: "#0070C0",
	"Dark Blue": "#002060",
	Purple: "#7030A0",
} as const;

/** The colours of a theme that the picker shows, in its order. */
export const PICKER_COLOURS = [
	"Background 1",
	"Text 1",
	"Background 2",
	"Text 2",
	"Accent 1",
	"Accent 2",
	"Accent 3",
	"Accent 4",
	"Accent 5",
	"Accent 6",
] as const;

/** A theme colour, lighter or darker by a percentage of its lightness or as it is. */
export interface ThemeShade {
	readonly base: (typeof PICKER_COLOURS)[number];
	readonly change: "Lighter" | "Darker" | null;
	readonly percent: number;
}

const HEX = /^#[0-9a-f]{6}$/i;
const VARIATION = /^(.+), (Lighter|Darker) ([1-9]\d?)%$/;

function isStandard(name: string): name is keyof typeof STANDARD_COLOURS {
	return Object.hasOwn(STANDARD_COLOURS, name);
}

/** The part of a colour kept, as a tint or shade is written: two hex digits. */
function writtenPart(kept: number): string {
	return Math.round(kept * 255)
		.toString(16)
		.padStart(2, "0")
		.toUpperCase();
}

/** The w:color of a theme colour with its variation, or undefined for a name that is none. */
function themedElement(name: string, theme: Theme): XmlElement | undefined {
	const [, base = name, change, percent = "0"] = VARIATION.exec(name) ?? [];
	const id = themeColourId(base);
	if (id === undefined) return undefined;
	const kept = 1 - Number(percent) / 100;
	const parts = { tint: change === "Lighter" ? kept : 1, shade: change === "Darker" ? kept : 1 };
	return element("w:color", {
		"w:val": themeColour(id, parts, theme)?.hex.slice(1),
		"w:themeColor": id,
		"w:themeTint": change === "Lighter" ? writtenPart(kept) : undefined,
		"w:themeShade": change === "Darker" ? writtenPart(kept) : undefined,
	});
}

/** The w:color that a colour's name stands for, as text.font-colour takes it, or undefined for none. */
export function colourElement(name: string, theme: Theme): XmlElement | undefined {
	if (name === "Automatic") return element("w:color", { "w:val": "auto" });
	const own = isStandard(name) ? STANDARD_COLOURS[name] : name;
	if (HEX.test(own)) return element("w:color", { "w:val": own.slice(1).toUpperCase() });
	return themedElement(name, theme);
}

/** The colour a name stands for, to show it with as #RRGGBB: automatic text is black. */
export function colourHex(name: string, theme: Theme): string {
	const value = colourElement(name, theme)?.attributes["w:val"];
	return value === undefined || value === "auto" ? "#000000" : `#${value}`;
}

/** A theme colour's name as commands take it, such as Accent 1, Lighter 40%. */
export function shadeName({ base, change, percent }: ThemeShade): string {
	return change === null ? base : `${base}, ${change} ${percent}%`;
}

/** How the picker varies a colour by its lightness, from the row under it to the last. */
function variationsOf(hex: string): readonly (readonly ["Lighter" | "Darker", number])[] {
	const [, , lightness] = hslOf(rgbOf(hex));
	const each = (change: "Lighter" | "Darker", ...percents: readonly number[]) =>
		percents.map((percent) => [change, percent] as const);
	if (lightness > 0.99) return each("Darker", 5, 15, 25, 35, 50);
	if (lightness > 0.8) return each("Darker", 10, 25, 50, 75, 90);
	if (lightness < 0.01) return each("Lighter", 50, 35, 25, 15, 5);
	if (lightness < 0.2) return each("Lighter", 90, 75, 50, 25, 10);
	return [...each("Lighter", 80, 60, 40), ...each("Darker", 25, 50)];
}

/** The theme's colours as the picker lays them out: a row of them as they are, then rows of their tints and shades. */
export function pickerShades(theme: Theme): ThemeShade[] {
	const plain = PICKER_COLOURS.map((base): ThemeShade => ({ base, change: null, percent: 0 }));
	const varied = plain.map(({ base }) =>
		variationsOf(`#${colourElement(base, theme)?.attributes["w:val"]}`),
	);
	const rows = [0, 1, 2, 3, 4].map((row) =>
		PICKER_COLOURS.flatMap((base, column): ThemeShade[] => {
			const variation = varied[column]?.[row];
			return variation === undefined ? [] : [{ base, change: variation[0], percent: variation[1] }];
		}),
	);
	return [...plain, ...rows.flat()];
}

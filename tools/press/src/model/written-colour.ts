import type { PressColour } from "@openware/tool-sdk/headless";
import { adjustHsl, hexOf, rgbOf } from "./colour-maths.ts";
import { SCHEME_COLOURS, type Theme } from "./theme.ts";
import type { XmlElement } from "./xml.ts";

/** The scheme colour and the picker's name of each name a w:themeColor gives. */
const THEME_COLOURS: Readonly<Record<string, readonly [keyof typeof SCHEME_COLOURS, string]>> = {
	text1: ["dk1", "Text 1"],
	dark1: ["dk1", "Text 1"],
	background1: ["lt1", "Background 1"],
	light1: ["lt1", "Background 1"],
	text2: ["dk2", "Text 2"],
	dark2: ["dk2", "Text 2"],
	background2: ["lt2", "Background 2"],
	light2: ["lt2", "Background 2"],
	accent1: ["accent1", "Accent 1"],
	accent2: ["accent2", "Accent 2"],
	accent3: ["accent3", "Accent 3"],
	accent4: ["accent4", "Accent 4"],
	accent5: ["accent5", "Accent 5"],
	accent6: ["accent6", "Accent 6"],
	hyperlink: ["hlink", "Hyperlink"],
	followedHyperlink: ["folHlink", "Followed Hyperlink"],
};

/** The part of a theme colour that a tint or shade written as two hex digits keeps, from 0 to 1. */
export function partKept(value: string | undefined): number {
	return /^[0-9a-f]{2}$/i.test(value ?? "") ? Number.parseInt(value ?? "", 16) / 255 : 1;
}

/** The theme colour named, lighter by a tint or darker by a shade. */
export function themeColour(
	name: string,
	kept: { tint: number; shade: number },
	theme: Theme,
): PressColour | undefined {
	const known = THEME_COLOURS[name];
	if (known === undefined) return undefined;
	const [scheme, title] = known;
	const base = theme.colours[SCHEME_COLOURS[scheme]];
	const lighter = Math.round((1 - kept.tint) * 100);
	const darker = Math.round((1 - kept.shade) * 100);
	const change =
		lighter > 0 ? { factor: kept.tint, offset: 1 - kept.tint } : { factor: kept.shade };
	const plain = lighter <= 0 && darker <= 0;
	const variation = lighter > 0 ? `, Lighter ${lighter}%` : `, Darker ${darker}%`;
	return {
		hex: plain ? base : hexOf(adjustHsl(rgbOf(base), 2, change)),
		theme: plain ? title : title + variation,
	};
}

/** The name a w:themeColor gives a colour that the picker names `title`. */
export function themeColourId(title: string): string | undefined {
	return Object.keys(THEME_COLOURS).find((id) => THEME_COLOURS[id]?.[1] === title);
}

/** The colour that attributes such as w:color's give, or undefined for the automatic one. */
export function readColour(
	holder: XmlElement | undefined,
	names: { value: string; theme: string },
	theme: Theme,
): PressColour | undefined {
	const attributes = holder?.attributes ?? {};
	const named = attributes[`w:${names.theme}`];
	const prefix = names.theme === "themeColor" ? "theme" : names.theme;
	const kept = {
		tint: partKept(attributes[`w:${prefix}Tint`]),
		shade: partKept(attributes[`w:${prefix}Shade`]),
	};
	const themed = named === undefined ? undefined : themeColour(named, kept, theme);
	if (themed !== undefined) return themed;
	const value = attributes[`w:${names.value}`] ?? "auto";
	if (!/^[0-9a-f]{6}$/i.test(value)) return undefined;
	return { hex: `#${value.toUpperCase()}`, theme: null };
}

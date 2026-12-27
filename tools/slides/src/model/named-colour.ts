import type { SlidesColour } from "@openware/tool-sdk/headless";
import type { t } from "../text.ts";
import {
	childElements,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

type TextKey = Parameters<typeof t>[0];

/** The theme colours by the names commands take, in the order colour menus show them. */
export const THEME_COLOURS = {
	"Text 1": { scheme: "tx1", label: "colour.text-1" },
	"Background 1": { scheme: "bg1", label: "colour.background-1" },
	"Text 2": { scheme: "tx2", label: "colour.text-2" },
	"Background 2": { scheme: "bg2", label: "colour.background-2" },
	"Accent 1": { scheme: "accent1", label: "colour.accent-1" },
	"Accent 2": { scheme: "accent2", label: "colour.accent-2" },
	"Accent 3": { scheme: "accent3", label: "colour.accent-3" },
	"Accent 4": { scheme: "accent4", label: "colour.accent-4" },
	"Accent 5": { scheme: "accent5", label: "colour.accent-5" },
	"Accent 6": { scheme: "accent6", label: "colour.accent-6" },
} as const satisfies Readonly<Record<string, { scheme: string; label: TextKey }>>;

/** The standard colours by the names commands take, in the order colour menus show them. */
export const STANDARD_COLOURS = {
	"Dark Red": { hex: "#C00000", label: "colour.dark-red" },
	Red: { hex: "#FF0000", label: "colour.red" },
	Orange: { hex: "#FFC000", label: "colour.orange" },
	Yellow: { hex: "#FFFF00", label: "colour.yellow" },
	"Light Green": { hex: "#92D050", label: "colour.light-green" },
	Green: { hex: "#00B050", label: "colour.green" },
	"Light Blue": { hex: "#00B0F0", label: "colour.light-blue" },
	Blue: { hex: "#0070C0", label: "colour.blue" },
	"Dark Blue": { hex: "#002060", label: "colour.dark-blue" },
	Purple: { hex: "#7030A0", label: "colour.purple" },
} as const satisfies Readonly<Record<string, { hex: string; label: TextKey }>>;

/** A share of 100 percent as Office Open XML writes it. */
function percentage(value: number): string {
	return String(Math.round(value * 1000));
}

function isThemeColour(name: string): name is keyof typeof THEME_COLOURS {
	return Object.hasOwn(THEME_COLOURS, name);
}

function isStandardColour(name: string): name is keyof typeof STANDARD_COLOURS {
	return Object.hasOwn(STANDARD_COLOURS, name);
}

/** The elements that make a theme colour lighter or darker by a share of 100 percent. */
function variation(kind: string | undefined, percent: number): XmlElement[] {
	if (kind === undefined) return [];
	const kept = element("a:lumMod", { val: percentage(100 - percent) });
	return kind === "Darker" ? [kept] : [kept, element("a:lumOff", { val: percentage(percent) })];
}

/** A theme colour's element, such as the one of Accent 1, Lighter 40%. */
function themeElement(name: string): XmlElement | undefined {
	const [, base = "", kind, percent] = /^(.+?)(?:, (Lighter|Darker) (\d?\d)%)?$/.exec(name) ?? [];
	if (!isThemeColour(base)) return undefined;
	const { scheme } = THEME_COLOURS[base];
	return element("a:schemeClr", { val: scheme }, variation(kind, Number(percent)));
}

/** The #RRGGBB a text gives by value, in upper case, or undefined when it gives none. */
export function hexColour(text: string): string | undefined {
	return /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : undefined;
}

/** The elements that make a colour lighter or darker. */
const BRIGHTNESS = ["a:lumMod", "a:lumOff"];

/** A colour's element as much lighter or darker as given, from -100 to 100 percent, in place of how light it is made now. */
export function withBrightness(colour: XmlElement, brightness: number): XmlElement {
	const kept = childElements(colour).filter(({ name }) => !BRIGHTNESS.includes(name));
	const kind = brightness < 0 ? "Darker" : "Lighter";
	const changes = brightness === 0 ? [] : variation(kind, Math.abs(brightness));
	return withChildren(colour, [...changes, ...kept]);
}

/** How much lighter or darker than itself an element makes its colour, from -100 to 100 percent, or undefined for one that it changes in another way. */
export function brightnessOf(colour: XmlElement): number | undefined {
	const changes = childElements(colour).filter(({ name }) => !name.startsWith("a:alpha"));
	if (changes.some(({ name }) => !BRIGHTNESS.includes(name))) return undefined;
	const factor = numberAttribute(findChild(colour, "a:lumMod"), "val", 100_000) / 1000;
	const offset = numberAttribute(findChild(colour, "a:lumOff"), "val", 0) / 1000;
	if (Math.abs(factor + offset - 100) < 0.01) return offset;
	return offset === 0 && factor < 100 ? factor - 100 : undefined;
}

/** A colour's element with a transparency, a share of 100 percent, in place of the one it has. */
export function withTransparency(colour: XmlElement, transparency: number): XmlElement {
	const kept = childElements(colour).filter((each) => !each.name.startsWith("a:alpha"));
	const alpha = element("a:alpha", { val: percentage(100 - transparency) });
	return withChildren(colour, transparency === 0 ? kept : [...kept, alpha]);
}

/**
 * The element of the colour named `name`: a theme colour with an optional tint or shade, such as
 * Accent 2, Lighter 40%, a standard colour, or #RRGGBB. `transparency` is a share of 100 percent.
 * Gives undefined for any other name.
 */
export function namedColour(name: string, transparency = 0): XmlElement | undefined {
	const hex = isStandardColour(name) ? STANDARD_COLOURS[name].hex : hexColour(name);
	const colour =
		hex === undefined ? themeElement(name) : element("a:srgbClr", { val: hex.slice(1) });
	return colour === undefined ? undefined : withTransparency(colour, transparency);
}

/** The name that gives a colour the state tells, without its transparency: a theme colour's, a standard colour's or its #RRGGBB. */
export function nameOfColour({ theme, hex }: SlidesColour): string {
	if (theme !== null && themeElement(theme) !== undefined) return theme;
	const standard = Object.entries(STANDARD_COLOURS).find(([, colour]) => colour.hex === hex);
	return standard?.[0] ?? hex;
}

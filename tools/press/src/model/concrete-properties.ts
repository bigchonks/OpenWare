import type { PressColour } from "@openware/tool-sdk/headless";
import type { Theme } from "./theme.ts";
import { readColour } from "./written-colour.ts";
import { element, type XmlElement } from "./xml.ts";

/** The attributes of w:rFonts that name a font of the theme, each with the one that names a font itself. */
const FONT_SLOTS = new Map([
	["w:asciiTheme", "w:ascii"],
	["w:hAnsiTheme", "w:hAnsi"],
]);

/** The attributes that hold a colour, by the property and as `readColour` takes them. */
const COLOURS: Readonly<Record<string, readonly { value: string; theme: string }[]>> = {
	"w:color": [{ value: "val", theme: "themeColor" }],
	"w:u": [{ value: "color", theme: "themeColor" }],
	"w:shd": [
		{ value: "fill", theme: "themeFill" },
		{ value: "color", theme: "themeColor" },
	],
};

function isOfTheme(name: string): boolean {
	return /theme/i.test(name);
}

function ownAttributes({ attributes }: XmlElement): Record<string, string> {
	const own = Object.entries(attributes).filter(([name]) => !isOfTheme(name));
	return Object.fromEntries(own);
}

function namedFonts({ attributes }: XmlElement, { fonts }: Theme): Record<string, string> {
	const named = [...FONT_SLOTS].flatMap(([themed, plain]) => {
		const font = attributes[themed];
		if (font === undefined) return [];
		return [[plain, font.startsWith("major") ? fonts.heading : fonts.body]];
	});
	return Object.fromEntries(named);
}

function written(colour: PressColour | undefined): string {
	return colour?.hex.slice(1) ?? "auto";
}

function namedColours(property: XmlElement, theme: Theme): Record<string, string> {
	const colours = (COLOURS[property.name] ?? []).map((names) => [
		`w:${names.value}`,
		written(readColour(property, names, theme)),
	]);
	return Object.fromEntries(colours);
}

/** A property with the fonts and colours that it takes from a theme named themselves, so that it looks the same under another theme. */
export function concreteProperty(property: XmlElement, theme: Theme): XmlElement {
	const named =
		property.name === "w:rFonts" ? namedFonts(property, theme) : namedColours(property, theme);
	return element(property.name, { ...ownAttributes(property), ...named }, property.children);
}

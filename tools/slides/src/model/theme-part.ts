import type { BuiltInTheme } from "./built-in-themes.ts";
import { effectFormats } from "./effect-formats.ts";
import { element, type XmlElement } from "./xml.ts";

const DRAWING_NAMESPACE = "http://schemas.openxmlformats.org/drawingml/2006/main";

/** A theme's colours by their elements' names, in the order a:clrScheme holds them. */
function schemeColours({ dark, light, accents, links }: BuiltInTheme): [string, string][] {
	return [
		["a:dk1", dark[0]],
		["a:lt1", light[0]],
		["a:dk2", dark[1]],
		["a:lt2", light[1]],
		...accents.map((hex, index): [string, string] => [`a:accent${index + 1}`, hex]),
		["a:hlink", links[0]],
		["a:folHlink", links[1]],
	];
}

function fonts(name: string, typeface: string): XmlElement {
	return element(name, {}, [
		element("a:latin", { typeface }),
		element("a:ea", { typeface: "" }),
		element("a:cs", { typeface: "" }),
	]);
}

/** The root of the theme part of a built-in theme. */
export function themePart(theme: BuiltInTheme): XmlElement {
	const { name } = theme;
	const colours = schemeColours(theme).map(([colour, val]) =>
		element(colour, {}, [element("a:srgbClr", { val })]),
	);
	return element("a:theme", { "xmlns:a": DRAWING_NAMESPACE, name }, [
		element("a:themeElements", {}, [
			element("a:clrScheme", { name }, colours),
			element("a:fontScheme", { name }, [
				fonts("a:majorFont", theme.fonts.heading),
				fonts("a:minorFont", theme.fonts.body),
			]),
			effectFormats(theme.effects),
		]),
		element("a:objectDefaults"),
		element("a:extraClrSchemeLst"),
	]);
}

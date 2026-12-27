import type { BuiltInTheme } from "./built-in-themes.ts";
import { effectFormats } from "./effect-formats.ts";
import { schemeElements } from "./theme-schemes.ts";
import { element, type XmlElement } from "./xml.ts";

const DRAWING_NAMESPACE = "http://schemas.openxmlformats.org/drawingml/2006/main";

/** The root of the theme part of a built-in theme. */
export function themePart(theme: BuiltInTheme): XmlElement {
	return element("a:theme", { "xmlns:a": DRAWING_NAMESPACE, name: theme.name }, [
		element("a:themeElements", {}, [...schemeElements(theme), effectFormats(theme.effects)]),
		element("a:objectDefaults"),
		element("a:extraClrSchemeLst"),
	]);
}

import { segmentStyle } from "../shared/segment-style.ts";
import { builtInSheet } from "./built-in-styles.ts";
import { currentDocument } from "./document.ts";
import { FALLBACKS, faceFor, loadWantedFonts } from "./fonts.ts";
import { propertiesOf } from "./properties.ts";
import { currentLayout } from "./state.ts";
import type { StyleEntry, StyleSheet } from "./styles.ts";
import { readTextLook, type TextLook } from "./text-look.ts";
import { element } from "./xml.ts";

/** The sizes that names are drawn between, in points, so that each is legible and the list stays short. */
const LEAST_SIZE = 9;
const MOST_SIZE = 20;

const CAPITALS = { none: "normal", small: "small-caps", all: "all-caps" } as const;

/** The style sheet that a style is from: the document's, or that of the built-in styles for one it does not have. */
function sheetOf({ id, name }: StyleEntry): StyleSheet {
	const { styles, theme } = currentDocument().looks;
	return styles.nameOf(id) === name ? styles : builtInSheet(theme);
}

/** The name of the style that a style is based on, or "" for none. */
export function baseName(style: StyleEntry): string {
	return sheetOf(style).nameOf(style.basedOn) ?? "";
}

/** How text in a style looks where nothing else formats it. */
export function styleLook(style: StyleEntry): TextLook {
	const { theme } = currentDocument().looks;
	const { id, type } = style;
	const sheet = sheetOf(style);
	const isCharacter = type === "character";
	const own = isCharacter
		? element("w:rPr", {}, [element("w:rStyle", { "w:val": id })])
		: undefined;
	const around = { table: undefined, style: isCharacter ? sheet.paragraphDefault : id };
	return readTextLook(sheet.text(propertiesOf(own), around), theme);
}

/** The CSS properties that draw a style's name in the style, on the colour of the document's paper. */
export function styleSample(style: StyleEntry): Record<string, string> {
	const look = styleLook(style);
	const size = Math.min(MOST_SIZE, Math.max(LEAST_SIZE, look.size));
	const paper = currentLayout().pages[0]?.paper.background;
	return {
		...segmentStyle(look, faceFor(look), FALLBACKS),
		"font-size": `${size}pt`,
		"font-variant": CAPITALS[look.capitals],
		"letter-spacing": `${look.spacing}pt`,
		...(paper === undefined ? {} : { "background-color": paper }),
	};
}

/** Loads the fonts that the names of styles are drawn in. */
export async function loadSampleFonts(styles: readonly StyleEntry[]): Promise<void> {
	const faces = styles.map((style) => faceFor(styleLook(style)));
	if (faces.some(({ bytes }) => bytes === undefined)) await loadWantedFonts();
}

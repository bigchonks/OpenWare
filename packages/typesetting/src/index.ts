import { FONT_FILES, type FontFiles } from "./font-files.ts";
import { readFile } from "./read-file.ts";

/** The open fonts an app can draw and embed, by the name a Font box shows. */
export type FontFamily = keyof typeof FONT_FILES;

export const FONT_FAMILIES = Object.keys(FONT_FILES) as readonly FontFamily[];

export interface FontStyle {
	readonly bold?: boolean;
	readonly italic?: boolean;
}

export function isFontFamily(name: string): name is FontFamily {
	return Object.hasOwn(FONT_FILES, name);
}

function fileOf(files: FontFiles, { bold = false, italic = false }: FontStyle): URL {
	if (bold && italic) return files.boldItalic ?? files.regular;
	if (bold) return files.bold ?? files.regular;
	return (italic ? files.italic : files.regular) ?? files.regular;
}

/**
 * The font as a TrueType file holding all its characters: give it to fontkit to measure and shape
 * text, to pdf-lib to embed it, and to `new FontFace(family, bytes)` to draw with it. STIX Two
 * Math has one style, which it answers for every style.
 */
export function loadFont(
	family: FontFamily,
	style: FontStyle = {},
): Promise<Uint8Array<ArrayBuffer>> {
	return readFile(fileOf(FONT_FILES[family], style));
}

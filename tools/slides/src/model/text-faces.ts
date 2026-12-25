import { type FontFamily, loadFont } from "@openware/typesetting";
import fontkit, { type Font } from "@pdf-lib/fontkit";
import { fontFamily } from "../shared/font-family.ts";

/** What of a text's formatting picks its font file. */
export interface FaceFormat {
	readonly font: string;
	readonly bold: boolean;
	readonly italic: boolean;
}

/** A font file that text is measured and drawn with. */
export interface TextFace {
	readonly bytes: Uint8Array;
	readonly font: Font;
}

/** The features that draw several characters as one, which the width of a line is measured without. */
export const PLAIN_LETTERS = { liga: false, clig: false, calt: false };

/** The fonts tried in turn for a character that a text's own font does not hold. */
const FALLBACKS: readonly FontFamily[] = ["Inter", "Liberation Sans", "STIX Two Math"];

/** The characters that show nothing, which no font needs to hold. */
const UNSEEN = /[\s\p{C}]/u;

/** The fonts loaded so far, by family and style. */
const faces = new Map<string, Promise<TextFace>>();

async function loadFace(family: FontFamily, bold: boolean, italic: boolean): Promise<TextFace> {
	const bytes = await loadFont(family, { bold, italic });
	return { bytes, font: fontkit.create(bytes) };
}

function faceOfFamily(family: FontFamily, { bold, italic }: FaceFormat): Promise<TextFace> {
	const key = `${family} ${bold} ${italic}`;
	const known = faces.get(key);
	if (known !== undefined) return known;
	const loading = loadFace(family, bold, italic);
	faces.set(key, loading);
	loading.catch(() => faces.delete(key));
	return loading;
}

/** The font that text of a format is drawn in, loaded once. */
export function faceOf(format: FaceFormat): Promise<TextFace> {
	return faceOfFamily(fontFamily(format.font), format);
}

function holds({ font }: TextFace, character: string): boolean {
	return UNSEEN.test(character) || font.hasGlyphForCodePoint(character.codePointAt(0) ?? 0);
}

/** The font that a character of a format is drawn in: the format's, or the first other one that holds the character. */
export async function faceForCharacter(format: FaceFormat, character: string): Promise<TextFace> {
	const own = await faceOf(format);
	if (holds(own, character)) return own;
	for (const family of FALLBACKS) {
		const face = await faceOfFamily(family, format);
		if (holds(face, character)) return face;
	}
	return own;
}

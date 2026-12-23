import { type FontFamily, loadFont } from "@openware/typesetting";

/** The fonts asked for so far, by family and style. */
const asked = new Set<string>();

/** Loads a font for the page, once; the browser draws the text in it again when it arrives. */
export function requestFont(
	family: FontFamily,
	{ bold = false, italic = false }: { bold?: boolean; italic?: boolean } = {},
): void {
	const key = `${family} ${bold} ${italic}`;
	if (asked.has(key)) return;
	asked.add(key);
	loadFont(family, { bold, italic })
		.then((bytes) => {
			const descriptors = {
				weight: bold ? "bold" : "normal",
				style: italic ? "italic" : "normal",
			};
			document.fonts.add(new FontFace(family, bytes, descriptors));
		})
		.catch(() => asked.delete(key));
}

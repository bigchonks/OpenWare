import fontkit from "@pdf-lib/fontkit";
import { describe, expect, it } from "vitest";
import { FONT_FAMILIES, type FontFamily, isFontFamily, loadFont } from "../src/index.ts";

const STYLES = [{}, { italic: true }, { bold: true }, { bold: true, italic: true }];

const opened = async (family: FontFamily, style = {}) =>
	fontkit.create(await loadFont(family, style));

describe("the fonts apps share", () => {
	it.each(FONT_FAMILIES)("%s holds each style under its own name", async (family) => {
		const names = await Promise.all(
			STYLES.map(async (style) => (await opened(family, style)).postscriptName),
		);
		const styles = family === "STIX Two Math" ? 1 : STYLES.length;
		expect(new Set(names).size).toBe(styles);
		for (const name of names) expect(name).toMatch(new RegExp(`^${family.replaceAll(" ", "")}`));
	});

	it.each(FONT_FAMILIES)("%s draws the letters of Openware's languages", async (family) => {
		const font = await opened(family);
		const { glyphs } = font.layout("Harbour àâäçéèêëîïñôöõùûüÿßæœÀÉÑ¿¡ €–’“”");
		expect(glyphs.filter((glyph) => glyph.id === 0)).toEqual([]);
	});

	it("keeps the widths of Arial and Courier New in Liberation", async () => {
		const width = async (family: FontFamily) => {
			const font = await opened(family);
			return font.layout("Hamburgefonstiv").advanceWidth / font.unitsPerEm;
		};
		expect(await width("Liberation Sans")).toBeCloseTo(7.558, 2);
		expect(await width("Liberation Mono")).toBeCloseTo(15 * 0.6001, 2);
	});

	it("knows its own names only", () => {
		expect(isFontFamily("Lato")).toBe(true);
		expect(isFontFamily("Calibri")).toBe(false);
		expect(isFontFamily("toString")).toBe(false);
	});
});

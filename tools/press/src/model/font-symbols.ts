import { createEffect, createMemo } from "solid-js";
import { faceFor, fontVersion, loadWantedFonts } from "./fonts.ts";
import { symbolSubsets } from "./symbol-subsets.ts";

/** The font that symbols in the font `font` are drawn with, which is loaded once `isWanted`, and the characters it holds, none before it is loaded. */
export function createFontSymbols(font: () => string, isWanted: () => boolean) {
	const face = createMemo(() => {
		fontVersion();
		return faceFor({ font: font(), bold: false, italic: false });
	});
	createEffect(() => {
		if (isWanted() && face().bytes === undefined) void loadWantedFonts();
	});
	const subsets = createMemo(() => {
		if (!isWanted() || face().bytes === undefined) return [];
		return symbolSubsets((codePoint) => face().advance(codePoint) !== undefined);
	});
	return { family: () => face().family, subsets };
}

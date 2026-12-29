import type { PressPageFill } from "@openware/tool-sdk/headless";
import type { OpenDocument } from "./open-document.ts";
import { readPart } from "./package.ts";
import { isOn } from "./properties.ts";
import { settingsOf } from "./settings.ts";
import { readColour } from "./written-colour.ts";
import { findChild } from "./xml.ts";

/** The colour of a document's pages, or null for white ones: a document has its background shown only where its settings say so. */
export function readPageFill({ pack, main, looks }: OpenDocument): PressPageFill | null {
	const isShown = isOn(findChild(settingsOf(pack, main), "w:displayBackgroundShape"));
	if (!isShown) return null;
	const background = findChild(readPart(pack, main), "w:background");
	const names = { value: "color", theme: "themeColor" };
	const colour = readColour(background, names, looks.theme);
	return colour === undefined ? null : { kind: "solid", colour };
}

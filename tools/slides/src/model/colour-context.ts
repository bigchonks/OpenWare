import type { DrawingContext } from "./colour.ts";
import type { Master } from "./presentation.ts";
import { findChild } from "./xml.ts";

/** What the colours of a slide master are read with: its theme, by the names it maps. */
export function colourContext({ root, theme }: Pick<Master, "root" | "theme">): DrawingContext {
	const map = findChild(root, "p:clrMap")?.attributes ?? {};
	return { theme, map, images: new Map() };
}

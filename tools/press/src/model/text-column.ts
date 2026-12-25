import { currentDocument, selection } from "./document.ts";
import { holdsObject } from "./drawing.ts";
import type { Layout, PlacedLine } from "./layout.ts";
import { lineAt } from "./movement.ts";
import { cursorPlace, type Selection } from "./selection.ts";
import { shownLayout } from "./shown-layout.ts";
import { selectedPage } from "./state.ts";

/** The column of text that the cursor is in, across its page. Lengths are in points. */
export interface TextColumn {
	/** The place of its page, from 0. */
	readonly page: number;
	readonly pageWidth: number;
	/** How far its left edge is from the page's. */
	readonly left: number;
	readonly width: number;
}

function cursorLine(layout: Layout, selected: Selection): PlacedLine | undefined {
	const place = cursorPlace(selected);
	return place && lineAt(layout, place);
}

/** The line with the cursor, or the one that the first selected object stands in or is anchored to. */
function selectedLine(layout: Layout, selected: Selection): PlacedLine | undefined {
	if (selected.kind !== "objects") return cursorLine(layout, selected);
	const [name] = selected.names;
	const anchored = currentDocument().drawings.find(({ drawing }) => holdsObject(drawing, name));
	return anchored && layout.lines.get(anchored.paragraph)?.[0];
}

/** The column of the cursor or the selected object in a layout. */
export function columnIn(layout: Layout): TextColumn {
	const selected = selection();
	const line = selectedLine(layout, selected);
	const page = selectedPage(layout, selected) - 1;
	const { width: pageWidth = 0, margins = { left: 0, right: 0 } } = layout.pages[page] ?? {};
	return {
		page,
		pageWidth,
		left: line?.left ?? margins.left,
		width: line?.box.columnWidth ?? pageWidth - margins.left - margins.right,
	};
}

/** The column that the ruler measures: the one of the cursor or the selected object in the view that is shown. */
export function currentColumn(): TextColumn {
	return columnIn(shownLayout());
}

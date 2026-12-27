import type { AxisPosition } from "./drawing.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import type { ParagraphBlock, Story, TableBlock } from "./stories.ts";
import { pointsFromTwips, twipsOf } from "./units.ts";
import type { WrapSettings } from "./wrap-settings.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** Where a table that text goes round stands. It is anchored to the paragraph after it. */
export interface TableFloat extends Pick<WrapSettings, "distances"> {
	readonly horizontal: AxisPosition;
	readonly vertical: AxisPosition;
}

/** A table that text goes round. */
export interface FloatingTable {
	readonly table: TableBlock;
	readonly float: TableFloat;
}

/** The property of a table that has text go round it. */
const FLOAT = "w:tblpPr";

/** How far text stays from the sides of a table that is dragged out of it, in twentieths of a point. */
const USUAL_DISTANCE = 180;

/** How far below its paragraph a table is written that is right at that, in twentieths of a point: other programs take 0 for a table in line with the text. */
const LEAST_DOWN = 1;

/** What a table's place is measured from where the file calls that the text. */
const TEXT_ACROSS = "column";
const TEXT_DOWN = "paragraph";

/** The attributes that tell a table's place on each axis. */
const ACROSS = { offset: "w:tblpX", align: "w:tblpXSpec" };
const DOWN = { offset: "w:tblpY", align: "w:tblpYSpec" };

function floatElement(table: XmlElement): XmlElement | undefined {
	return findChild(table, `w:tblPr/${FLOAT}`);
}

/** Reads one axis of a w:tblpPr. */
function readAxis(
	own: XmlElement,
	{ from, offset, align }: { from: string; offset: string; align: string },
): AxisPosition {
	const aligned = own.attributes[align];
	return {
		from,
		align: aligned === "inline" ? undefined : aligned,
		offset: pointsFromTwips(numberAttribute(own, offset, 0)),
	};
}

/** Where a table stands that text goes round, or undefined for one in line with the text. */
export function readTableFloat({ element: table }: TableBlock): TableFloat | undefined {
	const own = floatElement(table);
	if (own === undefined) return undefined;
	const { "w:horzAnchor": across = "text", "w:vertAnchor": down = "margin" } = own.attributes;
	const distance = (name: string) => {
		return Math.max(0, pointsFromTwips(numberAttribute(own, name, 0)));
	};
	return {
		horizontal: readAxis(own, {
			from: across === "text" ? TEXT_ACROSS : across,
			...ACROSS,
		}),
		vertical: readAxis(own, {
			from: down === "text" ? TEXT_DOWN : down,
			...DOWN,
		}),
		distances: {
			top: distance("w:topFromText"),
			bottom: distance("w:bottomFromText"),
			left: distance("w:leftFromText"),
			right: distance("w:rightFromText"),
		},
	};
}

/** The w:tblPr of a table that is in line with the text. */
export function withoutFloat(settings: XmlElement): XmlElement {
	return withoutProperties(settings, FLOAT, "w:tblOverlap");
}

/** The w:tblPr of a table that text goes round, at a side or in the middle of what it is placed in: where it is told now, or else beside the paragraph after it. */
export function withSide(settings: XmlElement, side: string): XmlElement {
	const own = findChild(settings, FLOAT)?.attributes;
	const usual = {
		...{ "w:leftFromText": USUAL_DISTANCE, "w:rightFromText": USUAL_DISTANCE },
		...{ "w:vertAnchor": "text", "w:horzAnchor": "text", "w:tblpY": LEAST_DOWN },
	};
	const placed = { ...(own ?? usual), "w:tblpX": undefined, "w:tblpXSpec": side };
	return withProperty(settings, element(FLOAT, placed));
}

/** The attributes of a w:tblpPr for one axis, which is told by a side or by an offset of so many twentieths of a point. */
function axisAttributes(
	{ align }: AxisPosition,
	twips: number,
	names: { readonly offset: string; readonly align: string },
) {
	return align === undefined ? { [names.offset]: twips } : { [names.align]: align };
}

/** The w:tblPr of a table that text goes round, at a place. */
export function withTableFloat(
	settings: XmlElement,
	{ horizontal, vertical, distances }: TableFloat,
): XmlElement {
	const across = twipsOf(horizontal.offset);
	const down = twipsOf(vertical.offset) || LEAST_DOWN;
	const placed = element(FLOAT, {
		"w:leftFromText": twipsOf(distances.left),
		"w:rightFromText": twipsOf(distances.right),
		"w:topFromText": twipsOf(distances.top),
		"w:bottomFromText": twipsOf(distances.bottom),
		"w:vertAnchor": vertical.from === TEXT_DOWN ? "text" : vertical.from,
		"w:horzAnchor": horizontal.from === TEXT_ACROSS ? "text" : horizontal.from,
		...axisAttributes(horizontal, across, ACROSS),
		...axisAttributes(vertical, down, DOWN),
	});
	return withProperty(settings, placed);
}

/** The w:tblPr of a table that starts `left` points from its page's left edge and, where `top` is given, as far from its top edge, with text round it. */
export function withPagePlace(
	settings: XmlElement,
	{ left, top }: { readonly left: number; readonly top?: number },
): XmlElement {
	const own = findChild(settings, FLOAT)?.attributes;
	const down = top !== undefined && {
		"w:vertAnchor": "page",
		"w:tblpYSpec": undefined,
		"w:tblpY": twipsOf(top),
	};
	const placed = element(FLOAT, {
		...(own ?? { "w:leftFromText": USUAL_DISTANCE, "w:rightFromText": USUAL_DISTANCE }),
		"w:horzAnchor": "page",
		"w:tblpXSpec": undefined,
		"w:tblpX": twipsOf(left),
		...down,
	});
	return withProperty(settings, placed);
}

/** Tables inside more tables than this stay in line, so that a damaged file cannot nest them without end. */
const MOST_AROUND = 8;

/** Every text that some texts and the cells of their tables hold, which are inside `around` tables themselves. */
function storiesWithin(stories: readonly Story[], around = 0): Story[] {
	if (around > MOST_AROUND) return [];
	return stories.flatMap((story) => {
		const cells = story.tables.flatMap(({ rows }) => rows.flatMap((row) => row.cells));
		return [
			story,
			...storiesWithin(
				cells.map((cell) => cell.story),
				around + 1,
			),
		];
	});
}

/** The tables of some texts and of their cells that text goes round, by the paragraph after each. A table with none after it stays in line. */
export function floatingTables(
	stories: readonly Story[],
): ReadonlyMap<ParagraphBlock, readonly FloatingTable[]> {
	const anchored = new Map<ParagraphBlock, readonly FloatingTable[]>();
	for (const { blocks } of storiesWithin(stories)) {
		let waiting: FloatingTable[] = [];
		for (const block of blocks) {
			if (block.kind === "table") {
				const float = readTableFloat(block);
				if (float !== undefined) waiting.push({ table: block, float });
			} else if (waiting.length > 0) {
				anchored.set(block, waiting);
				waiting = [];
			}
		}
	}
	return anchored;
}

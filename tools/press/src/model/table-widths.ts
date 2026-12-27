import { element, type XmlElement } from "./xml.ts";

/** The ways in which the columns of a table get their widths: as set, from what they hold, or from the width between the margins. */
export const AUTOFITS = ["fixed", "contents", "window"] as const;

export type AutoFit = (typeof AUTOFITS)[number];

/** All of a width, in the fiftieths of a per cent that files count it in. */
const WHOLE = 5000;

/** How wide a table or a cell is. */
interface WrittenWidth {
	/** Left out, a fixed width is worked out from the grid. */
	readonly twips?: number;
	/** What part it is of the width around it, up to 1. */
	readonly share: number;
}

/** The width of a table or a cell as its element, w:tblW or w:tcW. */
export function widthElement(
	name: string,
	autofit: AutoFit,
	{ twips, share }: WrittenWidth,
): XmlElement {
	if (autofit === "window") {
		return element(name, { "w:w": Math.round(WHOLE * share), "w:type": "pct" });
	}
	const isSet = autofit === "fixed" && twips !== undefined;
	return element(name, { "w:w": isSet ? twips : 0, "w:type": isSet ? "dxa" : "auto" });
}

/** Widths in proportion to others that add up to `total`, in whole twips. */
export function scaledWidths(widths: readonly number[], total: number): number[] {
	const edges = [0];
	for (const width of widths) edges.push((edges.at(-1) ?? 0) + width);
	const scale = total / (edges.at(-1) || 1);
	const edge = (at: number) => Math.round((edges[at] ?? 0) * scale);
	return widths.map((_, at) => Math.max(1, edge(at + 1) - edge(at)));
}

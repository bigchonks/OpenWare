import { points } from "../../../shared/points.ts";

/** A line at the edge of a cell or a paragraph, or null for none. */
type BorderLine = {
	readonly style: string;
	readonly width: number;
	readonly colour: string;
} | null;

const STYLES: Readonly<Record<string, string>> = {
	double: "double",
	dotted: "dotted",
	dashed: "dashed",
	dashSmallGap: "dashed",
	dotDash: "dashed",
	dotDotDash: "dashed",
};

/** The CSS border that draws a line. */
export function borderLine(border: BorderLine): string {
	if (border === null) return "none";
	return `${points(border.width)} ${STYLES[border.style] ?? "solid"} ${border.colour}`;
}

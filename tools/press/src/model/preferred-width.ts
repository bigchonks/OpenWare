import { t } from "../text.ts";
import { measurementProblem } from "./length-unit.ts";
import { LEAST_WIDTH, MOST_WIDTH } from "./table-limits.ts";
import { pointsFromTwips, twipsOf } from "./units.ts";
import { element, numberAttribute, type XmlElement } from "./xml.ts";

/** The width that a table, a column or a cell is to have: in points, as a share of what is around it, or none of its own. */
export type PreferredWidth = number | `${number}%` | "none";

/** A hundredth of a width in the fiftieths of a per cent that files count it in. */
const PER_CENT = 50;

/** The least and the most per cent that a width can be of what is around it, as in other word processors. */
export const PERCENT_RANGE = { least: 1, most: 600 } as const;

/** A number of per cent as text gives it, with its sign. */
const WRITTEN = /^(\d+(?:\.\d+)?)\s*%$/;

/** How many per cent a width is of what is around it, or undefined for one in points and for none. */
export function percentOf(width: PreferredWidth): number | undefined {
	return typeof width === "string" && width !== "none" ? Number.parseFloat(width) : undefined;
}

/** The width that an argument gives, or undefined when it is left out. Throws when it gives none that a table can have. */
export function widthArgument(value: unknown): PreferredWidth | undefined {
	if (value === undefined || value === "none") return value;
	if (typeof value === "number") {
		if (value >= LEAST_WIDTH && value <= MOST_WIDTH) return value;
		throw new Error(measurementProblem(LEAST_WIDTH, MOST_WIDTH));
	}
	const [, written] = (typeof value === "string" && WRITTEN.exec(value)) || [];
	const percent = Number(written);
	if (percent >= PERCENT_RANGE.least && percent <= PERCENT_RANGE.most) return `${percent}%`;
	throw new Error(t("problem.preferred-width", PERCENT_RANGE));
}

/** The width that an element such as a w:tblW holds. One that is missing or 0 is none. */
export function readPreferredWidth(width: XmlElement | undefined): PreferredWidth {
	const { "w:type": type = "dxa", "w:w": written = "" } = width?.attributes ?? {};
	const value = numberAttribute(width, "w:w", 0);
	if (type === "auto" || type === "nil" || value <= 0) return "none";
	if (written.endsWith("%")) return `${value}%`;
	return type === "pct" ? `${value / PER_CENT}%` : pointsFromTwips(value);
}

/** The element, such as a w:tblW, that holds a width. */
export function preferredWidthElement(name: string, width: PreferredWidth): XmlElement {
	if (width === "none") return element(name, { "w:w": 0, "w:type": "auto" });
	const percent = percentOf(width);
	if (percent !== undefined) {
		return element(name, { "w:w": Math.round(percent * PER_CENT), "w:type": "pct" });
	}
	return element(name, { "w:w": twipsOf(Number(width)), "w:type": "dxa" });
}

/** A width in twips, `around` being that of what it is a share of, or undefined for none. */
export function twipsIn(width: PreferredWidth, around: number): number | undefined {
	if (width === "none") return undefined;
	const percent = percentOf(width);
	return percent === undefined ? twipsOf(Number(width)) : Math.round((around * percent) / 100);
}

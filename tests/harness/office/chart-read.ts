import { descendants, find, findAll, textIn, type XmlElement } from "./xml.ts";

// What a saved chart part (c:chartSpace) holds, and the sample data a new column chart has.

/** An attribute such as firstRow or hMerge: on when it is 1 or true. */
export function isOn(value: string | undefined): boolean {
	return value === "1" || value === "true";
}

const FILLS: Readonly<Record<string, string>> = {
	"a:noFill": "none",
	"a:solidFill": "solid",
	"a:gradFill": "gradient",
	"a:blipFill": "picture",
	"a:pattFill": "pattern",
	"a:grpFill": "group",
};

/** The fill an element holds as its child, such as a:tcPr's or c:spPr's: none, solid <colour> (solid accent2, solid FF0000), gradient and so on; null when it holds none. */
export function fillOf(element: XmlElement | undefined): string | null {
	const fill = element?.children.find((child) => FILLS[child.name] !== undefined);
	if (fill === undefined) return null;
	if (fill.name !== "a:solidFill") return FILLS[fill.name] ?? null;
	const colour = fill.children[0];
	const value = colour?.attributes.val ?? "";
	return `solid ${colour?.name === "a:srgbClr" ? value.toUpperCase() : value}`;
}

/** The sample data a new column chart has: Series 1 to 3 over Category 1 to 4. */
export const SAMPLE = {
	categories: ["Category 1", "Category 2", "Category 3", "Category 4"],
	series: [
		{ name: "Series 1", values: [4.3, 2.5, 3.5, 4.5] },
		{ name: "Series 2", values: [2.4, 4.4, 1.8, 2.8] },
		{ name: "Series 3", values: [2, 2, 3, 5] },
	],
} as const;

/** The grid's column letters, A first. */
export const COLUMNS = "ABCDEFGHIJ";

interface SeriesData {
	readonly name: string;
	readonly values: readonly (number | null)[];
}

/** The Edit Data grid of a chart whose series are columns: categories down A from A2, each series' name in row 1 from B1 and its values below it. */
export function gridOf(
	categories: readonly string[],
	series: readonly SeriesData[],
): Record<string, string | number> {
	const grid: Record<string, string | number> = {};
	categories.forEach((category, row) => {
		grid[`A${row + 2}`] = category;
	});
	series.forEach((each, index) => {
		const column = COLUMNS[index + 1] ?? "";
		grid[`${column}1`] = each.name;
		each.values.forEach((value, row) => {
			if (value !== null) grid[`${column}${row + 2}`] = value;
		});
	});
	return grid;
}

/** Every c:ser of a chart part's plot area, in order. */
export function plotSeries(chartSpace: XmlElement): XmlElement[] {
	return descendants(find(chartSpace, "c:chart/c:plotArea"), "c:ser");
}

/** A boolean element such as c:varyColors or c:overlay: on when its val is 1 or true or left out; undefined when there is no element. */
export function flag(element: XmlElement | undefined): boolean | undefined {
	if (element === undefined) return undefined;
	const value = element.attributes.val;
	return value === undefined || isOn(value);
}

/** The val of the element down `path`, such as c:barDir. */
export function valOf(element: XmlElement | undefined, path: string): string | undefined {
	return find(element, path)?.attributes.val;
}

/** The val of the element down `path` as a number, or undefined. */
export function numberOf(element: XmlElement | undefined, path: string): number | undefined {
	const value = valOf(element, path);
	return value === undefined ? undefined : Number(value);
}

/** What a series' c:tx, c:cat, c:val, c:xVal or c:yVal holds: the cells it refers to (c:f) and its cached points by index, null where a point is missing. */
export function cached(element: XmlElement | undefined): {
	ref: string | null;
	points: (string | null)[];
} {
	const reference = element?.children.find((child) => child.name.endsWith("Ref"));
	const cache =
		reference?.children.find((child) => child.name.endsWith("Cache")) ??
		element?.children.find((child) => child.name.endsWith("Lit"));
	const found = findAll(cache, "c:pt").map(
		(point) => [Number(point.attributes.idx ?? 0), textIn(find(point, "c:v"))] as const,
	);
	const count = Math.max(
		Number(valOf(cache, "c:ptCount") ?? 0),
		...found.map(([index]) => index + 1),
	);
	const points: (string | null)[] = Array.from({ length: count }, () => null);
	for (const [index, value] of found) points[index] = value;
	const direct = find(element, "c:v");
	if (points.length === 0 && direct !== undefined) points.push(textIn(direct));
	return { ref: reference === undefined ? null : textIn(find(reference, "c:f")), points };
}

/** A saved series' name, categories (or x values) and values (or y values), from their caches. */
export function seriesData(series: XmlElement | undefined): {
	name: string | null;
	categories: (string | null)[];
	values: (number | null)[];
} {
	const values = cached(find(series, "c:val") ?? find(series, "c:yVal")).points;
	return {
		name: cached(find(series, "c:tx")).points[0] ?? null,
		categories: cached(find(series, "c:cat") ?? find(series, "c:xVal")).points,
		values: values.map((value) => (value === null ? null : Number(value))),
	};
}

/** `element` without the element down `path`, to compare the rest of a part. */
export function pruned(element: XmlElement, path: string): XmlElement {
	const [step, ...rest] = path.split("/");
	const children = element.children.flatMap((child, index) => {
		const first = element.children.findIndex((each) => each.name === step);
		if (child.name !== step || index !== first) return [child];
		return rest.length === 0 ? [] : [pruned(child, rest.join("/"))];
	});
	return { ...element, children };
}

/** The colour of a saved series' own solid fill: its element's kind and value, and its modifiers. */
export const seriesColour = (series: XmlElement) => {
	const colour = find(series, "c:spPr/a:solidFill")?.children[0];
	return {
		value: colour?.attributes.val ?? null,
		mods: (colour?.children ?? []).map((mod) => `${mod.name}=${mod.attributes.val ?? ""}`),
	};
};

/** The size and bold of a chart title's text as drawn: each run's own or its paragraph's defaults. */
export const titleFormats = (title: XmlElement | undefined) => {
	const body = find(title, "c:tx/c:rich") ?? find(title, "c:txPr");
	return findAll(body, "a:p").flatMap((paragraph) => {
		const defaults = find(paragraph, "a:pPr/a:defRPr")?.attributes ?? {};
		const runs = findAll(paragraph, "a:r").map((run) => find(run, "a:rPr")?.attributes ?? {});
		return (runs.length > 0 ? runs : [{}]).map((own) => ({
			size: own.sz ?? defaults.sz,
			bold: isOn(own.b ?? defaults.b),
		}));
	});
};

/** The fill of each of a chart title's runs, its own or its paragraph's default, as fillOf gives it. */
export const titleFills = (title: XmlElement | undefined) =>
	findAll(find(title, "c:tx/c:rich") ?? find(title, "c:txPr"), "a:p").flatMap((paragraph) => {
		const own = findAll(paragraph, "a:r").map((run) => fillOf(find(run, "a:rPr")));
		const fallback = fillOf(find(paragraph, "a:pPr/a:defRPr"));
		return (own.length > 0 ? own : [null]).map((fill) => fill ?? fallback);
	});

/** The text sizes the axes' and the legend's c:txPr give. */
export const otherSizes = (chartSpace: XmlElement) =>
	["c:plotArea/c:catAx", "c:plotArea/c:valAx", "c:legend"].map((path) =>
		findAll(find(find(chartSpace, `c:chart/${path}`), "c:txPr"), "a:p").map(
			(paragraph) => find(paragraph, "a:pPr/a:defRPr")?.attributes.sz ?? null,
		),
	);

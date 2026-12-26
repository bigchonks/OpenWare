import type { StyleOptions, StyleOrder } from "./style-options.ts";

/** What a list of styles goes by. */
interface Style {
	readonly name: string;
	readonly type: string;
	readonly link: string | undefined;
	readonly priority: number;
	readonly shown: "always" | "once used" | "never";
}

/** What a list of styles knows of the document. */
export interface StyleSource<Listed extends Style> {
	/** The names of the styles that its paragraphs and text are in. */
	readonly used: ReadonlySet<string>;
	/** The names of the styles that it holds itself. */
	readonly held: ReadonlySet<string>;
	/** The name of the font that a style gives text. */
	fontOf(style: Listed): string;
	/** The name of the style that a style is based on, or "" for none. */
	baseOf(style: Listed): string;
}

type Listing = Pick<StyleOptions, "show" | "sort" | "showNextHeading">;

/** The heading before one that lists show only once that is used, or undefined for any other style. */
function headingAbove(name: string): string | undefined {
	const [, level] = /^Heading ([3-9])$/.exec(name) ?? [];
	return level === undefined ? undefined : `Heading ${Number(level) - 1}`;
}

/** Whether the styles recommended have one among them. */
function isRecommended(
	{ name, shown }: Style,
	used: ReadonlySet<string>,
	showNextHeading: boolean,
): boolean {
	if (shown === "never") return false;
	const above = headingAbove(name);
	if (used.has(name)) return true;
	return above === undefined ? shown === "always" : showNextHeading && used.has(above);
}

function isListed<Listed extends Style>(
	style: Listed,
	{ used, held }: StyleSource<Listed>,
	{ show, showNextHeading }: Listing,
): boolean {
	const isTwin = style.type === "character" && style.link !== undefined;
	if (isTwin) return false;
	if (show === "All styles") return true;
	if (show === "In current document") return held.has(style.name);
	if (show === "In use") return used.has(style.name);
	return isRecommended(style, used, showNextHeading);
}

function compareText(one: string, other: string): number {
	return one.localeCompare(other, "en", { numeric: true });
}

/** What an order compares before the names of two styles. */
function compareBy<Listed extends Style>(
	order: StyleOrder,
	{ fontOf, baseOf }: StyleSource<Listed>,
): (one: Listed, other: Listed) => number {
	switch (order) {
		case "Alphabetical":
			return () => 0;
		case "As Recommended":
			return (one, other) => one.priority - other.priority;
		case "Font":
			return (one, other) => compareText(fontOf(one), fontOf(other));
		case "Based on":
			return (one, other) => compareText(baseOf(one), baseOf(other));
		case "By type":
			// Paragraph styles stand before character styles.
			return (one, other) => compareText(other.type, one.type);
	}
}

/** The styles that lists show, in their order. */
export function listedStyles<Listed extends Style>(
	styles: readonly Listed[],
	source: StyleSource<Listed>,
	listing: Listing,
): Listed[] {
	const compare = compareBy(listing.sort, source);
	return styles
		.filter((style) => isListed(style, source, listing))
		.sort((one, other) => compare(one, other) || compareText(one.name, other.name));
}

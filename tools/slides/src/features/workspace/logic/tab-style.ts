/** A tab as it is drawn, in points. */
interface TabPlace {
	readonly width: number;
	/** How far the text after it is from where its paragraph's lines after the first start. */
	readonly landing: number;
}

/** The narrowest tab that CSS takes a tab stop for, as a share of the text's size, with some to spare. */
const NARROWEST = 0.4;

/** How far before the start of its paragraph's lines a tab counts as being at it, in points. */
const AT_START = 0.01;

/**
 * How a tab of text of a size is drawn, as CSS properties. A tab stop of the browser's own, where one
 * can lie, keeps the line under the text going on below it; a box as wide as the tab does elsewhere.
 */
export function tabStyle(tab: TabPlace | undefined, size: number): Record<string, string> {
	if (tab === undefined) return {};
	const { width, landing } = tab;
	const isStop = width > NARROWEST * size && landing - width > -AT_START;
	if (isStop) return { "tab-size": `${landing}px` };
	return {
		display: "inline-block",
		"inline-size": `${width}px`,
		"tab-size": "0",
		"text-indent": "0",
	};
}

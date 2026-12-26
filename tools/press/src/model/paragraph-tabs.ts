import type { PressTabStop } from "@openware/tool-sdk/headless";
import { withoutProperties, withProperty } from "./properties.ts";
import { pointsFromTwips, twipsOf } from "./units.ts";
import { childrenNamed, element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** A tab stop at a place in points from the text's left edge. */
export interface TabStop {
	readonly position: number;
	/** w:tab's w:val, such as left, center, right or decimal. */
	readonly kind: string;
	/** w:tab's w:leader, such as dot, or none. */
	readonly leader: string;
}

export type TabAlignment = PressTabStop["alignment"];
export type TabLeader = PressTabStop["leader"];

export const TAB_ALIGNMENTS: readonly TabAlignment[] = [
	"Left",
	"Centre",
	"Right",
	"Decimal",
	"Bar",
];
export const TAB_LEADERS: readonly TabLeader[] = [
	"None",
	"Dots",
	"Hyphens",
	"Underline",
	"Middle dots",
];

/** What w:tab's w:val calls each alignment. */
const WRITTEN_ALIGNMENTS: Readonly<Record<TabAlignment, string>> = {
	Left: "left",
	Centre: "center",
	Right: "right",
	Decimal: "decimal",
	Bar: "bar",
};

/** What w:tab's w:leader calls each leader. */
export const WRITTEN_LEADERS: Readonly<Record<TabLeader, string>> = {
	None: "none",
	Dots: "dot",
	Hyphens: "hyphen",
	Underline: "underscore",
	"Middle dots": "middleDot",
};

/** The alignment that each w:val stands for. A list's own stop, num, is none of them. */
const READ_ALIGNMENTS: Readonly<Record<string, TabAlignment>> = {
	left: "Left",
	start: "Left",
	center: "Centre",
	right: "Right",
	end: "Right",
	decimal: "Decimal",
	bar: "Bar",
};

/** The leader that each w:leader but none stands for. */
const READ_LEADERS: Readonly<Record<string, TabLeader>> = {
	dot: "Dots",
	hyphen: "Hyphens",
	underscore: "Underline",
	heavy: "Underline",
	middleDot: "Middle dots",
};

// Reading

function readStop({ attributes }: XmlElement, position: number): TabStop {
	return {
		position,
		kind: attributes["w:val"] ?? "left",
		leader: attributes["w:leader"] ?? "none",
	};
}

/** The tab stops that a w:tabs sets, by position, without those that it clears. */
export function readTabStops(tabs: XmlElement | undefined): TabStop[] {
	return childrenNamed(tabs, "w:tab")
		.map((tab) => readStop(tab, pointsFromTwips(numberAttribute(tab, "w:pos", 0))))
		.filter(({ kind }) => kind !== "clear")
		.sort((one, other) => one.position - other.position);
}

/** Tab stops in the words of format.tabs, without a list's own. */
export function namedStops(stops: readonly TabStop[]): PressTabStop[] {
	return stops.flatMap(({ position, kind, leader }) => {
		const alignment = READ_ALIGNMENTS[kind];
		if (alignment === undefined) return [];
		return [{ position, alignment, leader: READ_LEADERS[leader] ?? "None" }];
	});
}

/** Whether a tab stop is at a position, as near as a file tells places apart. */
export function isStopAt(stop: PressTabStop, position: number): boolean {
	return twipsOf(stop.position) === twipsOf(position);
}

function isSameStop(one: PressTabStop, other: PressTabStop): boolean {
	const { alignment, leader } = one;
	return isStopAt(one, other.position) && alignment === other.alignment && leader === other.leader;
}

/** Whether two lists by position hold the same tab stops. */
export function areSameStops(
	ones: readonly PressTabStop[],
	others: readonly PressTabStop[],
): boolean {
	if (ones.length !== others.length) return false;
	return ones.every((stop, index) => {
		const other = others[index];
		return other !== undefined && isSameStop(stop, other);
	});
}

// Writing

function stopElement({ position, alignment, leader }: PressTabStop): XmlElement {
	return element("w:tab", {
		"w:val": WRITTEN_ALIGNMENTS[alignment],
		"w:leader": leader === "None" ? undefined : WRITTEN_LEADERS[leader],
		"w:pos": twipsOf(position),
	});
}

function clearElement({ position }: PressTabStop): XmlElement {
	return element("w:tab", { "w:val": "clear", "w:pos": twipsOf(position) });
}

/** The element that a paragraph sets a tab stop with: the one it has where that sets the same. */
function elementFor(stop: PressTabStop, own: readonly XmlElement[]): XmlElement {
	const same = own.find((tab) => {
		const [read] = namedStops(readTabStops(element("w:tabs", {}, [tab])));
		return read !== undefined && isSameStop(read, stop);
	});
	return same ?? stopElement(stop);
}

/**
 * A paragraph's own properties that leave it the tab stops `wanted`, given those that it inherits
 * from its style: it sets only the others itself, and clears what it inherits and is not wanted.
 */
export function withTabStops(
	own: XmlElement,
	{
		inherited,
		wanted,
	}: { readonly inherited: readonly PressTabStop[]; readonly wanted: readonly PressTabStop[] },
): XmlElement {
	const before = childrenNamed(findChild(own, "w:tabs"), "w:tab");
	const ofList = before.filter((tab) => tab.attributes["w:val"] === "num");
	const cleared = inherited.filter(
		({ position }) => !wanted.some((stop) => isStopAt(stop, position)),
	);
	const set = wanted.filter((stop) => !inherited.some((each) => isSameStop(each, stop)));
	const tabs = [
		...ofList,
		...cleared.map(clearElement),
		...set.map((stop) => elementFor(stop, before)),
	].sort((one, other) => numberAttribute(one, "w:pos", 0) - numberAttribute(other, "w:pos", 0));
	if (tabs.length === 0) return withoutProperties(own, "w:tabs");
	return withProperty(own, element("w:tabs", {}, tabs));
}

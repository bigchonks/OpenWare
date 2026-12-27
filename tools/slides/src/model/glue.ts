import {
	childElements,
	element,
	findChild,
	numberAttribute,
	replaceElement,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** An end of a line or connector: where it was drawn from, or to. */
export type End = "start" | "end";
export const ENDS = ["start", "end"] as const;

/** What an end is glued to: the id of an object of its slide, and which of its connection sites. */
export interface Glue {
	readonly id: string;
	readonly site: number;
}

/** What each end of a connector is glued to. One that is loose is left out. */
export type Glues = Readonly<Partial<Record<End, Glue>>>;

const NAMES = { start: "a:stCxn", end: "a:endCxn" } as const;

const CONNECTOR = "p:nvCxnSpPr/p:cNvCxnSpPr";

/** What each end of a connector's element is glued to. */
export function gluesOf(connector: XmlElement): Glues {
	const properties = findChild(connector, CONNECTOR);
	const glued = ENDS.flatMap((end) => {
		const mark = findChild(properties, NAMES[end]);
		const { id } = mark?.attributes ?? {};
		return id === undefined ? [] : [[end, { id, site: numberAttribute(mark, "idx", 0) }] as const];
	});
	return Object.fromEntries(glued);
}

/** A connector's element with its ends glued as `glues` tells, and those that it leaves out loose. */
export function withGlues(connector: XmlElement, glues: Glues): XmlElement {
	const properties = findChild(connector, CONNECTOR);
	if (properties === undefined) return connector;
	const children = childElements(properties);
	const marks: readonly string[] = Object.values(NAMES);
	const isLock = ({ name }: XmlElement) => name === "a:cxnSpLocks";
	const others = children.filter((each) => !isLock(each) && !marks.includes(each.name));
	const glued = ENDS.flatMap((end) => {
		const glue = glues[end];
		return glue === undefined ? [] : [element(NAMES[end], { id: glue.id, idx: glue.site })];
	});
	const changed = withChildren(properties, [...children.filter(isLock), ...glued, ...others]);
	return replaceElement(connector, properties, changed);
}

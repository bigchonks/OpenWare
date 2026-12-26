import { changeObjects } from "./change-objects.ts";
import type { DrawnObject } from "./objects.ts";
import { identityOf } from "./placeholder.ts";
import {
	booleanAttribute,
	childElements,
	element,
	replaceElement,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The element that holds the locks of each kind of object, by the name of the properties around it. */
const LOCKS: Readonly<Record<string, string>> = {
	"p:cNvSpPr": "a:spLocks",
	"p:cNvPicPr": "a:picLocks",
	"p:cNvCxnSpPr": "a:cxnSpLocks",
	"p:cNvGrpSpPr": "a:grpSpLocks",
	"p:cNvGraphicFramePr": "a:graphicFrameLocks",
};

/** The properties of an object that hold its locks, with those locks, or undefined for one that can have none. */
function lockHolder(source: XmlElement) {
	const properties = childElements(identityOf(source)).find(({ name }) => name in LOCKS);
	if (properties === undefined) return undefined;
	const name = LOCKS[properties.name] ?? "";
	const locks = childElements(properties).find((each) => each.name === name);
	return { properties, locks, name };
}

/** Whether an object keeps its proportions when one of its sides is set. */
export function isAspectLocked({ source }: DrawnObject): boolean {
	return booleanAttribute(lockHolder(source)?.locks, "noChangeAspect") ?? false;
}

function withAspectLock(source: XmlElement, isLocked: boolean): XmlElement {
	const holder = lockHolder(source);
	if (holder === undefined) return source;
	const { properties, locks, name } = holder;
	const changed = withAttribute(locks ?? element(name), "noChangeAspect", isLocked ? "1" : "0");
	if (locks !== undefined) return replaceElement(source, locks, changed);
	// First, as the file format wants the locks before anything else that the properties hold.
	const holding = withChildren(properties, [changed, ...properties.children]);
	return replaceElement(source, properties, holding);
}

/** Has objects of the current slide keep their proportions or not, in one change to the presentation. */
export function lockAspect(objects: readonly DrawnObject[], isLocked: boolean): void {
	const changing = objects.filter((object) => isAspectLocked(object) !== isLocked);
	changeObjects(
		changing.map((object) => ({ object })),
		(source) => withAspectLock(source, isLocked),
	);
}

import { withNodes } from "./with-nodes.ts";
import {
	booleanAttribute,
	childElements,
	element,
	findChild,
	withChildren,
	type XmlElement,
} from "./xml.ts";

const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main";
const LOCKED = "noChangeAspect";

/** What holds the lock of the frame that a drawing stands in, and the lock's name. */
const FRAME = { holder: "wp:cNvGraphicFramePr", lock: "a:graphicFrameLocks" };

/** The names of the locks that the elements which draw objects have, by those of the elements that hold them. */
const LOCKS: Readonly<Record<string, string>> = {
	"wps:cNvSpPr": "a:spLocks",
	"wps:cNvCnPr": "a:cxnSpLocks",
	"pic:cNvPicPr": "a:picLocks",
	"wpg:cNvGrpSpPr": "a:grpSpLocks",
};

/** The element around the one that holds a picture's lock. */
const PICTURE_NAMES = "pic:nvPicPr";

function isLocked(holder: XmlElement | undefined, lock: string): boolean {
	return booleanAttribute(findChild(holder, lock), LOCKED) === true;
}

/** Whether an object keeps its proportions, as its frame says or the element that draws it. */
export function keepsRatio(frame: XmlElement | undefined, graphic: XmlElement): boolean {
	if (isLocked(findChild(frame, FRAME.holder), FRAME.lock)) return true;
	const holders = [...childElements(graphic), ...childElements(findChild(graphic, PICTURE_NAMES))];
	return holders.some((holder) => isLocked(holder, LOCKS[holder.name] ?? ""));
}

/** An element with the lock in it on or off; the other things that the lock keeps stay. */
function withLock(holder: XmlElement, name: string, isOn: boolean): XmlElement {
	const old = findChild(holder, name);
	if (old === undefined && !isOn) return holder;
	const { [LOCKED]: _, ...others } = old?.attributes ?? { "xmlns:a": DRAWING };
	const attributes = isOn ? { ...others, [LOCKED]: 1 } : others;
	const lock = element(name, attributes, old?.children);
	return withChildren(holder, [lock, ...holder.children.filter((child) => child !== old)]);
}

/** The element that draws an object, with its own lock on or off. */
export function withGraphicLock(graphic: XmlElement, isOn: boolean): XmlElement {
	const children = graphic.children.map((child) => {
		if (typeof child === "string") return child;
		if (child.name === PICTURE_NAMES) return withGraphicLock(child, isOn);
		const lock = LOCKS[child.name];
		return lock === undefined ? child : withLock(child, lock, isOn);
	});
	return withNodes(graphic, children);
}

/** The frame that a drawing stands in, a wp:inline or wp:anchor, with its lock on or off. */
export function withFrameLock(frame: XmlElement, isOn: boolean): XmlElement {
	const old = findChild(frame, FRAME.holder);
	const holder = withLock(old ?? element(FRAME.holder), FRAME.lock, isOn);
	if (old !== undefined) {
		return withNodes(
			frame,
			frame.children.map((child) => (child === old ? holder : child)),
		);
	}
	const children = childElements(frame);
	const at = children.findIndex(({ name }) => name === "a:graphic");
	return withNodes(frame, children.toSpliced(at, 0, holder));
}

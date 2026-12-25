import { contains } from "./without-element.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** The run that holds an element of a paragraph, with nothing else but its formatting. Undefined where no run holds it. */
export function liftedRun(parent: XmlElement, target: XmlElement): XmlElement | undefined {
	const holds = (each: XmlElement) => each === target || contains(each, target);
	const holder = childElements(parent).find(holds);
	if (holder === undefined) return undefined;
	if (holder.name !== "w:r") return liftedRun(holder, target);
	const kept = childElements(holder).filter((part) => part.name === "w:rPr" || holds(part));
	return withChildren(holder, kept);
}

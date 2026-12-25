import { changeWithin } from "./change-paragraphs.ts";
import type { AnchoredDrawing } from "./open-document.ts";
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

/** The run that holds an object with its w:drawing changed, as the one to put elsewhere, or none where no run holds it. */
export function changedRun(
	{ paragraph, element }: AnchoredDrawing,
	change: (own: XmlElement) => XmlElement,
): XmlElement[] {
	const run = liftedRun(paragraph.element, element);
	return run === undefined ? [] : [changeWithin(run, new Map([[element, change]]))];
}

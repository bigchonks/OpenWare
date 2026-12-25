import { changeParagraphs } from "./change-paragraphs.ts";
import { type AxisPlace, axisPosition } from "./floating-object.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { changeInside } from "./with-nodes.ts";
import { childElements, findChild, withChildren, type XmlElement } from "./xml.ts";

/** A floating object with its next place along one axis of its page or both, each left out for one that stays. */
export interface AxisMove {
	readonly anchored: AnchoredDrawing;
	readonly across?: AxisPlace;
	readonly down?: AxisPlace;
}

/** A wp:anchor with its object at another place along one axis. A relative position stands in an alternative. */
export function withAxis(
	anchor: XmlElement,
	axis: "H" | "V",
	place: AxisPlace | undefined,
): XmlElement {
	if (place === undefined) return anchor;
	const name = `wp:position${axis}`;
	const isPosition = (child: XmlElement) =>
		child.name === name ||
		(child.name === "mc:AlternateContent" && findChild(child, `mc:Choice/${name}`) !== undefined);
	const children = childElements(anchor).map((child) =>
		isPosition(child) ? axisPosition(axis, place) : child,
	);
	const attributes = { ...anchor.attributes, simplePos: "0" };
	return { ...withChildren(anchor, children), attributes };
}

/** Puts floating objects at other places on their pages, anchored as before. That is no change to the text, so none of it is tracked. */
export function placeObjects(document: OpenDocument, moves: readonly AxisMove[]): OfficePackage {
	const changes = moves.map(({ anchored, across, down }) => {
		const place = (anchor: XmlElement) => withAxis(withAxis(anchor, "H", across), "V", down);
		return [
			{ element: anchored.element, story: anchored.paragraph.story },
			(own: XmlElement) => changeInside(own, place),
		] as const;
	});
	return changeParagraphs(document, new Map(changes));
}

import { type DrawnFill, NO_FILL } from "./fill.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The part of a sheet that holds its background, before its objects. */
const CONTENT = "p:cSld";
const BACKGROUND = "p:bg";

/** Whether a slide, layout or master has a background of its own. */
export function hasOwnBackground(root: XmlElement): boolean {
	return findChild(root, `${CONTENT}/${BACKGROUND}`) !== undefined;
}

/** A slide, layout or master with `backgrounds`, one or none, as its own. */
function withBackgrounds(root: XmlElement, backgrounds: readonly XmlElement[]): XmlElement {
	const children = childElements(root).map((each) => {
		if (each.name !== CONTENT) return each;
		const kept = childElements(each).filter(({ name }) => name !== BACKGROUND);
		return withChildren(each, [...backgrounds, ...kept]);
	});
	return withChildren(root, children);
}

/** A slide, layout or master with a fill element, such as a:solidFill, as its background. */
export function withBackground(root: XmlElement, fill: XmlElement): XmlElement {
	const properties = element("p:bgPr", {}, [fill, element("a:effectLst")]);
	return withBackgrounds(root, [element(BACKGROUND, {}, [properties])]);
}

/** A slide or layout that shows the background of what it is made from again. */
export function withoutBackground(root: XmlElement): XmlElement {
	return withBackgrounds(root, []);
}

/** A sheet that a background can come from: a slide, its layout or its master. */
interface Sheet {
	readonly path: string;
	readonly root: XmlElement;
}

/** The path of the first of some sheets that has a background of its own, or of the first where none has. */
export function backgroundOrigin(sheets: readonly [Sheet, ...Sheet[]]): string {
	const origin = sheets.find(({ root }) => hasOwnBackground(root));
	return (origin ?? sheets[0]).path;
}

/** How transparent a background is, as a share of 100 percent. */
export function backgroundTransparency({ colour, layout }: DrawnFill = NO_FILL): number {
	return layout?.transparency ?? colour?.transparency ?? 0;
}

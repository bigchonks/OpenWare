import {
	childElements,
	element,
	findChild,
	withChildren,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** The order that Office Open XML wants the parts of p:viewPr and of p:cSldViewPr in. */
export const VIEW_ORDER = [
	"p:normalViewPr",
	"p:slideViewPr",
	"p:outlineViewPr",
	"p:notesTextViewPr",
	"p:sorterViewPr",
	"p:notesViewPr",
	"p:gridSpacing",
	"p:extLst",
];
const SLIDE_VIEW_ORDER = ["p:cViewPr", "p:guideLst"];

/** What to change of the properties of the slide editor's view. */
interface SlideViewChange {
	readonly attributes: Readonly<Record<string, string>>;
	/** The guides to put in place of its own, which stay when these are left out. */
	readonly guides?: readonly XmlElement[];
}

/** The p:cSldViewPr of view properties, which tells how the slide editor shows a slide, or undefined where they have none. */
export function slideViewPart(properties: XmlElement | undefined): XmlElement | undefined {
	return findChild(properties, "p:slideViewPr/p:cSldViewPr");
}

/** The properties of a slide editor's view that a file says nothing of: at 100 %, from the slide's corner, and without a grid to snap to. */
function newSlideView(): XmlElement {
	const whole = { n: 1, d: 1 };
	const scale = element("p:scale", {}, [element("a:sx", whole), element("a:sy", whole)]);
	const view = element("p:cViewPr", {}, [scale, element("p:origin", { x: 0, y: 0 })]);
	return element("p:cSldViewPr", { snapToGrid: 0 }, [view]);
}

/** View properties with those of the slide editor's view changed, which they get where they have none. */
export function withSlideView(
	properties: XmlElement,
	{ attributes, guides }: SlideViewChange,
): XmlElement {
	const before = slideViewPart(properties) ?? newSlideView();
	const changed = { ...before, attributes: { ...before.attributes, ...attributes } };
	const slideView =
		guides === undefined
			? changed
			: withElements(changed, {
					order: SLIDE_VIEW_ORDER,
					replaced: ["p:guideLst"],
					added: guides.length === 0 ? [] : [element("p:guideLst", {}, guides)],
				});
	const outer = findChild(properties, "p:slideViewPr") ?? element("p:slideViewPr");
	const others = childElements(outer).filter(({ name }) => name !== "p:cSldViewPr");
	return withElements(properties, {
		order: VIEW_ORDER,
		replaced: ["p:slideViewPr"],
		added: [withChildren(outer, [slideView, ...others])],
	});
}

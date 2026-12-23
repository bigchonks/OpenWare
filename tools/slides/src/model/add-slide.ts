import {
	freePartPath,
	type OfficePackage,
	readPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { identityOf, isFooter, placeholderName, placeholderOf, shapesOf } from "./placeholder.ts";
import { type Layout, mainPart } from "./presentation.ts";
import { masterColours, placeholderShape, SHEET_NAMESPACES, shapeTree } from "./sheet-xml.ts";
import {
	childElements,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

const SLIDE_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml";

/** The lowest id p:sldId allows. */
const FIRST_SLIDE_ID = 256;

/** The elements that come before p:sldIdLst in p:presentation. */
const BEFORE_SLIDES: ReadonlySet<string> = new Set([
	"p:sldMasterIdLst",
	"p:notesMasterIdLst",
	"p:handoutMasterIdLst",
]);

/** The layout's placeholders that a new slide gets, empty; its date, footer and slide number stay on the layout. */
function emptyPlaceholders(layout: Layout): XmlElement[] {
	const text = [
		element("a:bodyPr"),
		element("a:lstStyle"),
		element("a:p", {}, [element("a:endParaRPr", { lang: "en-US" })]),
	];
	const marks = shapesOf(layout.root).flatMap((shape) => {
		const placeholder = placeholderOf(shape);
		const mark = findChild(identityOf(shape), "p:nvPr/p:ph");
		if (placeholder === null || mark === undefined || isFooter(placeholder)) return [];
		return [{ mark, name: placeholderName(placeholder) }];
	});
	return marks.map(({ mark, name }, index) =>
		placeholderShape({ id: index + 2, name, mark, text }),
	);
}

function slideXml(layout: Layout): XmlElement {
	return element("p:sld", SHEET_NAMESPACES, [
		element("p:cSld", {}, [shapeTree(emptyPlaceholders(layout))]),
		masterColours(),
	]);
}

/** The main part's root with `relationship` listed as the slide at `index`, counting from 0. */
function listSlide(root: XmlElement, relationship: string, index: number): XmlElement {
	const list = findChild(root, "p:sldIdLst");
	const slides = childElements(list);
	const ids = slides.map((slide) => numberAttribute(slide, "id", FIRST_SLIDE_ID));
	const id = Math.max(FIRST_SLIDE_ID - 1, ...ids) + 1;
	const added = element("p:sldId", { id, "r:id": relationship });
	const listed = element("p:sldIdLst", {}, slides.toSpliced(index, 0, added));
	const others = childElements(root).filter((each) => each !== list);
	const place = others.filter((each) => BEFORE_SLIDES.has(each.name)).length;
	return withChildren(root, others.toSpliced(place, 0, listed));
}

/** Adds an empty slide with `layout` so that it is at `index`, counting from 0. Gives its part's path too. */
export function addSlide(
	start: OfficePackage,
	layout: Layout,
	index: number,
): { pack: OfficePackage; path: string } {
	const main = mainPart(start);
	const path = freePartPath(start, "ppt/slides/slide");
	let pack = withPart(start, path, slideXml(layout));
	pack = withContentType(pack, path, SLIDE_TYPE);
	pack = relateParts(pack, path, "slideLayout", layout.path).pack;
	const related = relateParts(pack, main, "slide", path);
	const root = listSlide(readPart(related.pack, main), related.id, index);
	return { pack: withPart(related.pack, main, root), path };
}

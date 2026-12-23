import {
	freePartPath,
	type OfficePackage,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { identityOf, isFooter, placeholderName, placeholderOf, shapesOf } from "./placeholder.ts";
import type { Layout } from "./presentation.ts";
import { masterColours, placeholderShape, SHEET_NAMESPACES, shapeTree } from "./sheet-xml.ts";
import { listSlide } from "./slide-list.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

const SLIDE_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml";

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

/** Adds an empty slide with `layout` so that it is at `index`, counting from 0. Gives its part's path too. */
export function addSlide(
	start: OfficePackage,
	layout: Layout,
	index: number,
): { pack: OfficePackage; path: string } {
	const path = freePartPath(start, "ppt/slides/slide");
	let pack = withPart(start, path, slideXml(layout));
	pack = withContentType(pack, path, SLIDE_TYPE);
	pack = relateParts(pack, path, "slideLayout", layout.path).pack;
	return { pack: listSlide(pack, path, index), path };
}

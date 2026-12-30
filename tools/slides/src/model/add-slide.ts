import { emptyPlaceholder } from "./empty-placeholder.ts";
import {
	freePartPath,
	type OfficePackage,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { type Layout, slidePlaces } from "./presentation.ts";
import { masterColours, SHEET_NAMESPACES, shapeTree } from "./sheet-xml.ts";
import { listSlide } from "./slide-list.ts";
import { element, type XmlElement } from "./xml.ts";

const SLIDE_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml";

function slideXml(layout: Layout): XmlElement {
	const placeholders = slidePlaces(layout).map(({ source }, index) =>
		emptyPlaceholder(source, { id: index + 2, number: index + 1 }),
	);
	return element("p:sld", SHEET_NAMESPACES, [
		element("p:cSld", {}, [shapeTree(placeholders)]),
		masterColours(),
	]);
}

/** Adds an empty slide with `layout` so that it is at `index`, counting from 0. Gives its part's path too, a free one unless `path` is given. */
export function addSlide(
	start: OfficePackage,
	layout: Layout,
	index: number,
	path = freePartPath(start, "ppt/slides/slide"),
): { pack: OfficePackage; path: string } {
	let pack = withPart(start, path, slideXml(layout));
	pack = withContentType(pack, path, SLIDE_TYPE);
	pack = relateParts(pack, path, "slideLayout", layout.path).pack;
	return { pack: listSlide(pack, path, index), path };
}

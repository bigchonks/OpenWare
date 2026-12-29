import {
	findPart,
	type OfficePackage,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { element, findChild, textInside } from "./xml.ts";

/** Where a document that Press makes has its properties, the content type of that part and its namespaces. */
const PART = "docProps/core.xml";
const TYPE = "application/vnd.openxmlformats-package.core-properties+xml";
const NAMESPACES = {
	"xmlns:cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
	"xmlns:dc": "http://purl.org/dc/elements/1.1/",
};

/** A property of the document as a whole, such as dc:title, or "" where it has none. */
export function coreProperty(pack: OfficePackage, name: string): string {
	const path = relatedPart(pack, "", "core-properties");
	const root = path === undefined ? undefined : findPart(pack, path);
	return textInside(findChild(root, name)).trim();
}

/** A package that has no properties yet with its author. */
export function withAuthor(pack: OfficePackage, author: string): OfficePackage {
	const root = element("cp:coreProperties", NAMESPACES, [element("dc:creator", {}, [author])]);
	const held = withContentType(withPart(pack, PART, root), PART, TYPE);
	return relateParts(held, "", "core-properties", PART).pack;
}

import { findPart, type OfficePackage, relatedPart } from "./package.ts";
import { findChild, textInside } from "./xml.ts";

/** A property of the document as a whole, such as dc:title, or "" where it has none. */
export function coreProperty(pack: OfficePackage, name: string): string {
	const path = relatedPart(pack, "", "core-properties");
	const root = path === undefined ? undefined : findPart(pack, path);
	return textInside(findChild(root, name)).trim();
}

import { WORD_TYPE } from "./new-document.ts";
import {
	type OfficePackage,
	readPart,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { element } from "./xml.ts";

/**
 * The path of the part that holds the settings, the styles, the lists or the notes of the document at `main`, in the
 * package itself or, when that has none, in one with an empty part for them in that part's namespace.
 */
export function ensurePart(
	pack: OfficePackage,
	main: string,
	kind: "settings" | "styles" | "numbering" | "footnotes" | "endnotes",
): { readonly pack: OfficePackage; readonly path: string } {
	const known = relatedPart(pack, main, kind);
	if (known !== undefined && pack.parts.has(known)) return { pack, path: known };
	const path = `word/${kind}.xml`;
	const namespace = readPart(pack, main).attributes["xmlns:w"];
	const added = withPart(pack, path, element(`w:${kind}`, { "xmlns:w": namespace }));
	const typed = withContentType(added, path, `${WORD_TYPE}.${kind}+xml`);
	return { pack: relateParts(typed, main, kind, path).pack, path };
}

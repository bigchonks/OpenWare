import { element, findChild, type XmlElement } from "./xml.ts";

/** A content control round something inserted from a gallery, which files name so that it is found again, tagged with the name `tag` of what was chosen where that is to be found too. */
export function buildingBlock(
	gallery: string,
	content: readonly XmlElement[],
	tag?: string,
): XmlElement {
	const tagged = tag === undefined ? [] : [element("w:tag", { "w:val": tag })];
	const kind = element("w:docPartObj", {}, [
		element("w:docPartGallery", { "w:val": gallery }),
		element("w:docPartUnique"),
	]);
	return element("w:sdt", {}, [
		element("w:sdtPr", {}, [...tagged, kind]),
		element("w:sdtContent", {}, content),
	]);
}

/** The gallery that a content control is from, or undefined for any other element. */
export function galleryOf(holder: XmlElement): string | undefined {
	if (holder.name !== "w:sdt") return undefined;
	const gallery = findChild(holder, "w:sdtPr/w:docPartObj/w:docPartGallery");
	return gallery?.attributes["w:val"];
}

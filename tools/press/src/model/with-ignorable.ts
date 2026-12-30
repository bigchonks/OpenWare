import { childElements, type XmlElement } from "./xml.ts";

export const COMPATIBILITY = "http://schemas.openxmlformats.org/markup-compatibility/2006";
/** The namespace of what Word 2010 added to the text, whose usual prefix is w14. */
export const WORD_2010 = "http://schemas.microsoft.com/office/word/2010/wordml";
/** The namespace of what Word 2013 added to the text, whose usual prefix is w15. */
export const WORD_2012 = "http://schemas.microsoft.com/office/word/2012/wordml";

/** The root of a part that uses names of a later version, under a prefix that programs which do not know them pass over. */
export function withIgnorable(root: XmlElement, prefix: string, namespace: string): XmlElement {
	const { "mc:Ignorable": ignored = "", ...others } = root.attributes;
	const prefixes = ignored.split(" ").filter((each) => each !== "");
	const attributes = {
		"xmlns:mc": COMPATIBILITY,
		[`xmlns:${prefix}`]: namespace,
		...others,
		"mc:Ignorable": [...new Set([...prefixes, prefix])].join(" "),
	};
	return { ...root, attributes };
}

const DECLARED = "xmlns:w14";

/** Whether an element or one inside it has a name of Word 2010's that nothing on the way to it declares. */
function usesWord2010(parent: XmlElement): boolean {
	if (parent.attributes[DECLARED] !== undefined) return false;
	return parent.name.startsWith("w14:") || childElements(parent).some(usesWord2010);
}

/** The root of a part with the prefix of what Word 2010 added declared, where something in it needs that. */
export function withWord2010(root: XmlElement): XmlElement {
	return usesWord2010(root) ? withIgnorable(root, "w14", WORD_2010) : root;
}

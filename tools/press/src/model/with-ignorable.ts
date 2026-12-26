import type { XmlElement } from "./xml.ts";

const COMPATIBILITY = "http://schemas.openxmlformats.org/markup-compatibility/2006";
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

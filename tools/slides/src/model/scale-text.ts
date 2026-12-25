import {
	childElements,
	numberAttribute,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The smallest size of text that files hold, in hundredths of a point. */
const SMALLEST_TEXT = 100;

const RUN_LENGTHS = ["sz"];
const PARAGRAPH_LENGTHS = ["marL", "marR", "indent", "defTabSz"];

/** The attributes that hold a length which follows the size of text, by the elements they are on. */
const LENGTHS: Readonly<Record<string, readonly string[]>> = {
	"a:rPr": RUN_LENGTHS,
	"a:defRPr": RUN_LENGTHS,
	"a:endParaRPr": RUN_LENGTHS,
	"a:pPr": PARAGRAPH_LENGTHS,
	"a:defPPr": PARAGRAPH_LENGTHS,
	"a:tab": ["pos"],
	"a:spcPts": ["val"],
	"a:buSzPts": ["val"],
	"a:bodyPr": ["lIns", "tIns", "rIns", "bIns"],
	"a:tcPr": ["marL", "marR", "marT", "marB"],
};

function lengthsOn(name: string): readonly string[] {
	return LENGTHS[name] ?? (/^a:lvl\dpPr$/.test(name) ? PARAGRAPH_LENGTHS : []);
}

function withScaledLength(parent: XmlElement, name: string, scale: number): XmlElement {
	if (parent.attributes[name] === undefined) return parent;
	const length = Math.round(numberAttribute(parent, name, 0) * scale);
	return withAttribute(
		parent,
		name,
		String(name === "sz" ? Math.max(SMALLEST_TEXT, length) : length),
	);
}

/** An element with the text in it `scale` times larger: its size, and the spacing, indents and margins round it. */
export function withScaledText(parent: XmlElement, scale: number): XmlElement {
	if (scale === 1) return parent;
	const own = lengthsOn(parent.name).reduce(
		(before, name) => withScaledLength(before, name, scale),
		parent,
	);
	if (childElements(own).length === 0) return own;
	const children = own.children.map((child) =>
		typeof child === "string" ? child : withScaledText(child, scale),
	);
	return withChildren(own, children);
}

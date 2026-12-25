/** An XML element of a document's part. Elements never change: an edit makes new ones. */
export interface XmlElement {
	/** The name with its prefix as the file writes it, such as w:p. */
	readonly name: string;
	readonly attributes: Readonly<Record<string, string>>;
	readonly children: readonly XmlNode[];
}

export type XmlNode = XmlElement | string;

type AttributeValue = string | number | undefined;

/** A new element. Attributes given undefined are left out. */
export function element(
	name: string,
	attributes: Readonly<Record<string, AttributeValue>> = {},
	children: readonly XmlNode[] = [],
): XmlElement {
	const given = Object.entries(attributes).flatMap(([key, value]) =>
		value === undefined ? [] : [[key, String(value)] as const],
	);
	return { name, attributes: Object.fromEntries(given), children };
}

/** The elements directly inside `parent`, without its text. */
export function childElements(parent: XmlElement | undefined): XmlElement[] {
	return (parent?.children ?? []).filter((node) => typeof node !== "string");
}

/** The elements named `name` directly inside `parent`. */
export function childrenNamed(parent: XmlElement | undefined, name: string): XmlElement[] {
	return childElements(parent).filter((child) => child.name === name);
}

/** The first element at `path` below `parent`, such as w:pPr/w:jc. */
export function findChild(parent: XmlElement | undefined, path: string): XmlElement | undefined {
	let found = parent;
	for (const name of path.split("/")) {
		found = found?.children.find(
			(node): node is XmlElement => typeof node !== "string" && node.name === name,
		);
	}
	return found;
}

/** The text inside an element and the elements in it. */
export function textInside(parent: XmlElement | undefined): string {
	return (parent?.children ?? [])
		.map((node) => (typeof node === "string" ? node : textInside(node)))
		.join("");
}

/** The number an attribute holds, or `fallback` when it is missing or no number. */
export function numberAttribute(
	parent: XmlElement | undefined,
	name: string,
	fallback: number,
): number {
	const value = Number.parseFloat(parent?.attributes[name] ?? "");
	return Number.isFinite(value) ? value : fallback;
}

/** Whether an attribute holds a true value of XML Schema's boolean, or undefined when it is missing. */
export function booleanAttribute(
	parent: XmlElement | undefined,
	name: string,
): boolean | undefined {
	const value = parent?.attributes[name];
	return value === undefined ? undefined : value === "1" || value === "true" || value === "on";
}

/** `parent` holding `children` in place of its own. */
export function withChildren(parent: XmlElement, children: readonly XmlNode[]): XmlElement {
	return { ...parent, children };
}

const ESCAPES: Readonly<Record<string, string>> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"\t": "&#9;",
	"\n": "&#10;",
	"\r": "&#13;",
};

function escapeAll(text: string, characters: RegExp): string {
	return text.replace(characters, (character) => ESCAPES[character] ?? character);
}

function writeNode(node: XmlNode): string {
	if (typeof node === "string") return escapeAll(node, /[&<>\r]/g);
	const attributes = Object.entries(node.attributes)
		.map(([name, value]) => ` ${name}="${escapeAll(value, /[&<>"\t\n\r]/g)}"`)
		.join("");
	const start = `<${node.name}${attributes}`;
	if (node.children.length === 0) return `${start}/>`;
	return `${start}>${node.children.map(writeNode).join("")}</${node.name}>`;
}

/** The document whose root element is `root`, as the text of a part. */
export function xmlText(root: XmlElement): string {
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${writeNode(root)}`;
}

/** The document whose root element is `root`, as the bytes of a part. */
export function writeXml(root: XmlElement): Uint8Array {
	return new TextEncoder().encode(xmlText(root));
}

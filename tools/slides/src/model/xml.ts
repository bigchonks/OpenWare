/** An XML element of a presentation's part. Elements never change: an edit makes new ones. */
export interface XmlElement {
	/** The name with its prefix as the file writes it, such as p:sp. */
	readonly name: string;
	readonly attributes: Readonly<Record<string, string>>;
	readonly children: readonly XmlNode[];
}

export type XmlNode = XmlElement | string;

export type AttributeValue = string | number | undefined;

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

/** The first element at `path` below `parent`, such as p:spPr/a:xfrm. */
export function findChild(parent: XmlElement | undefined, path: string): XmlElement | undefined {
	let found = parent;
	for (const name of path.split("/")) {
		found = childElements(found).find((child) => child.name === name);
	}
	return found;
}

/** The elements named `name` anywhere inside `parent`, in the file's order. */
export function elementsNamed(parent: XmlElement | undefined, name: string): XmlElement[] {
	return childElements(parent).flatMap((child) => [
		...(child.name === name ? [child] : []),
		...elementsNamed(child, name),
	]);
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

/** Whether two nodes write the same XML, but for the order of attributes. */
function isSameNode(one: XmlNode | undefined, other: XmlNode | undefined): boolean {
	if (one === other) return true;
	if (typeof one !== "object" || typeof other !== "object") return false;
	return isSameElement(one, other);
}

/** Whether two elements write the same XML, but for the order of attributes. */
export function isSameElement(one: XmlElement, other: XmlElement): boolean {
	const names = Object.keys(one.attributes);
	return (
		one.name === other.name &&
		names.length === Object.keys(other.attributes).length &&
		names.every((name) => one.attributes[name] === other.attributes[name]) &&
		one.children.length === other.children.length &&
		one.children.every((child, index) => isSameNode(child, other.children[index]))
	);
}

/** `parent` holding `children` in place of its own. */
export function withChildren(parent: XmlElement, children: readonly XmlNode[]): XmlElement {
	return { ...parent, children };
}

/** `parent` with an attribute set to `value`. */
export function withAttribute(parent: XmlElement, name: string, value: string): XmlElement {
	return { ...parent, attributes: { ...parent.attributes, [name]: value } };
}

/** Elements to put into a parent whose children Office Open XML wants in an order. */
export interface OrderedElements {
	/** The names of the parent's children, in order. Any other goes last. */
	readonly order: readonly string[];
	/** The names of the children to take out. */
	readonly replaced: readonly string[];
	readonly added: readonly XmlElement[];
}

/** `parent` holding `added` in place of its children named in `replaced`, all of them in `order`. */
export function withElements(
	parent: XmlElement,
	{ order, replaced, added }: OrderedElements,
): XmlElement {
	const placeOf = ({ name }: XmlElement) => {
		const place = order.indexOf(name);
		return place === -1 ? order.length : place;
	};
	const kept = childElements(parent).filter((each) => !replaced.includes(each.name));
	const children = [...kept, ...added].sort((one, other) => placeOf(one) - placeOf(other));
	return withChildren(parent, children);
}

/** `parent` with each element directly inside it changed, or `parent` itself when `change` leaves them all as they are. */
function withChangedChildren(
	parent: XmlElement,
	change: (child: XmlElement) => XmlElement,
): XmlElement {
	const children = parent.children.map((node) => (typeof node === "string" ? node : change(node)));
	const isChanged = children.some((node, index) => node !== parent.children[index]);
	return isChanged ? withChildren(parent, children) : parent;
}

/** `parent` with `replacement` in place of `target`, which is `parent` itself or an element somewhere inside it. */
export function replaceElement(
	parent: XmlElement,
	target: XmlElement,
	replacement: XmlElement,
): XmlElement {
	if (parent === target) return replacement;
	return withChangedChildren(parent, (child) => replaceElement(child, target, replacement));
}

/** `parent` with the replacement of each element that `replacements` names in its place, also inside of other replacements. */
export function replaceElements(
	parent: XmlElement,
	replacements: ReadonlyMap<XmlElement, XmlElement>,
): XmlElement {
	return withChangedChildren(replacements.get(parent) ?? parent, (child) =>
		replaceElements(child, replacements),
	);
}

/** `parent` without the elements anywhere inside it that `matches` holds for. */
export function withoutElements(
	parent: XmlElement,
	matches: (element: XmlElement) => boolean,
): XmlElement {
	const kept = parent.children.filter((node) => typeof node === "string" || !matches(node));
	const children = kept.map((node) =>
		typeof node === "string" ? node : withoutElements(node, matches),
	);
	const isChanged =
		children.length !== parent.children.length ||
		children.some((node, index) => node !== parent.children[index]);
	return isChanged ? withChildren(parent, children) : parent;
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

/** The document whose root element is `root`, as the bytes of a part. */
export function writeXml(root: XmlElement): Uint8Array {
	const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
	return new TextEncoder().encode(head + writeNode(root));
}

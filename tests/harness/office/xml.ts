// A small XML reader for the parts of Office Open XML packages: elements, attributes and text. Each
// namespace is written with the prefix the standards use (a:, p:, r: and so on), whatever prefix
// the file gave it, so tests name elements as the spec does, such as a:xfrm. It throws on XML
// that is not well formed.

export interface XmlElement {
	/** The name with its namespace's usual prefix, such as a:xfrm; as written for a namespace not listed below. */
	readonly name: string;
	/** The attributes by name, prefixed as names are, such as r:id; one written without a prefix has none. */
	readonly attributes: Readonly<Record<string, string>>;
	readonly children: readonly XmlElement[];
	/** The text directly inside the element, entities decoded. */
	readonly text: string;
}

/** The usual prefix of each namespace; an empty one for the package's own, which files write unprefixed. */
const PREFIXES: Record<string, string> = {
	"http://schemas.openxmlformats.org/drawingml/2006/main": "a",
	"http://schemas.openxmlformats.org/presentationml/2006/main": "p",
	"http://schemas.openxmlformats.org/officeDocument/2006/relationships": "r",
	"http://schemas.openxmlformats.org/drawingml/2006/chart": "c",
	"http://schemas.openxmlformats.org/drawingml/2006/diagram": "dgm",
	"http://schemas.openxmlformats.org/drawingml/2006/picture": "pic",
	"http://schemas.openxmlformats.org/officeDocument/2006/math": "m",
	"http://schemas.openxmlformats.org/markup-compatibility/2006": "mc",
	"http://schemas.openxmlformats.org/package/2006/metadata/core-properties": "cp",
	"http://schemas.openxmlformats.org/officeDocument/2006/extended-properties": "",
	"http://schemas.openxmlformats.org/officeDocument/2006/custom-properties": "",
	"http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes": "vt",
	"http://schemas.openxmlformats.org/officeDocument/2006/customXml": "ds",
	"http://schemas.openxmlformats.org/package/2006/content-types": "",
	"http://schemas.openxmlformats.org/package/2006/relationships": "",
	"http://purl.org/dc/elements/1.1/": "dc",
	"http://purl.org/dc/terms/": "dcterms",
	"http://www.w3.org/2001/XMLSchema-instance": "xsi",
	"http://schemas.microsoft.com/office/powerpoint/2010/main": "p14",
	"http://schemas.microsoft.com/office/powerpoint/2012/main": "p15",
	"http://schemas.microsoft.com/office/powerpoint/2018/8/main": "p188",
	"http://schemas.microsoft.com/office/powerpoint/2013/main/command": "pc",
	"http://schemas.microsoft.com/office/drawing/2013/main/command": "ac",
	"http://schemas.microsoft.com/office/drawing/2010/main": "a14",
	"http://schemas.microsoft.com/office/drawing/2014/main": "a16",
	"http://schemas.microsoft.com/office/drawing/2016/SVG/main": "asvg",
	"http://schemas.microsoft.com/office/drawing/2017/decorative": "adec",
	"http://schemas.microsoft.com/office/drawing/2018/sketchyshapes": "ask",
	"http://schemas.openxmlformats.org/wordprocessingml/2006/main": "w",
	"http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing": "wp",
	"http://schemas.openxmlformats.org/officeDocument/2006/bibliography": "b",
	"http://schemas.openxmlformats.org/schemaLibrary/2006/main": "sl",
	"http://schemas.microsoft.com/office/word/2010/wordml": "w14",
	"http://schemas.microsoft.com/office/word/2012/wordml": "w15",
	"http://schemas.microsoft.com/office/word/2016/wordml/cid": "w16cid",
	"http://schemas.microsoft.com/office/word/2018/wordml/cex": "w16cex",
	"http://schemas.microsoft.com/office/word/2015/wordml/symex": "w16se",
	"http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing": "wp14",
	"http://schemas.microsoft.com/office/word/2010/wordprocessingShape": "wps",
	"http://schemas.microsoft.com/office/word/2010/wordprocessingGroup": "wpg",
	"http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas": "wpc",
	"http://schemas.microsoft.com/office/word/2010/wordprocessingInk": "wpi",
	"urn:schemas-microsoft-com:vml": "v",
	"urn:schemas-microsoft-com:office:office": "o",
	"urn:schemas-microsoft-com:office:word": "w10",
	"http://www.w3.org/2003/InkML": "inkml",
	"http://purl.oclc.org/ooxml/drawingml/main": "a",
	"http://purl.oclc.org/ooxml/presentationml/main": "p",
	"http://purl.oclc.org/ooxml/officeDocument/relationships": "r",
	"http://purl.oclc.org/ooxml/drawingml/chart": "c",
	"http://purl.oclc.org/ooxml/wordprocessingml/main": "w",
	"http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing": "wp",
};

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** Comments, declarations, CDATA, end tags, start tags (name, attributes, slash) and text. */
const TOKENS =
	/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)|(<)/g;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function decode(text: string): string {
	return text.replace(/&(?:(#x[0-9a-fA-F]+|#\d+|\w+);)?/g, (_, entity: string | undefined) => {
		if (entity === undefined) throw new Error("Not well-formed XML: an & that starts no entity");
		if (entity.startsWith("#x")) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
		if (entity.startsWith("#")) return String.fromCodePoint(Number(entity.slice(1)));
		const known = ENTITIES[entity];
		if (known === undefined) throw new Error(`Not well-formed XML: unknown entity &${entity};`);
		return known;
	});
}

interface Open {
	written: string;
	name: string;
	attributes: Record<string, string>;
	children: XmlElement[];
	text: string[];
	scope: ReadonlyMap<string, string>;
}

/** A written name as its namespace's usual prefix and local name. */
function resolve(
	written: string,
	scope: ReadonlyMap<string, string>,
	isAttribute: boolean,
): string {
	const colon = written.indexOf(":");
	if (colon < 0 && isAttribute) return written;
	const prefix = colon < 0 ? "" : written.slice(0, colon);
	const local = written.slice(colon + 1);
	if (prefix === "xml") return written;
	const uri = scope.get(prefix);
	if (uri === undefined) {
		if (prefix === "") return local;
		throw new Error(`Not well-formed XML: the prefix of ${written} is not declared`);
	}
	const usual = PREFIXES[uri];
	if (usual === undefined) return written;
	return usual === "" ? local : `${usual}:${local}`;
}

function startTag(written: string, source: string, parent: Open | undefined): Open {
	const raw: [string, string][] = [];
	const scope = new Map(parent?.scope ?? []);
	for (const [, name = "", double, single] of source.matchAll(ATTRIBUTE)) {
		const value = decode(double ?? single ?? "");
		if (name === "xmlns") scope.set("", value);
		else if (name.startsWith("xmlns:")) scope.set(name.slice(6), value);
		else raw.push([name, value]);
	}
	const attributes: Record<string, string> = {};
	for (const [name, value] of raw) attributes[resolve(name, scope, true)] = value;
	const name = resolve(written, scope, false);
	return { written, name, attributes, children: [], text: [], scope };
}

function close(open: Open): XmlElement {
	const { name, attributes, children, text } = open;
	return { name, attributes, children, text: text.join("") };
}

/** The elements open while a document is read, and its root once it is closed. */
interface Reading {
	readonly stack: Open[];
	root?: XmlElement;
}

function finish(reading: Reading, element: XmlElement): void {
	const parent = reading.stack.at(-1);
	if (parent !== undefined) parent.children.push(element);
	else if (reading.root === undefined) reading.root = element;
	else throw new Error("Not well-formed XML: more than one root element");
}

function endTag(reading: Reading, end: string): void {
	const done = reading.stack.pop();
	if (done?.written !== end) throw new Error(`Not well-formed XML: </${end}> closes nothing open`);
	finish(reading, close(done));
}

function addText(reading: Reading, value: string): void {
	const top = reading.stack.at(-1);
	if (top !== undefined) top.text.push(value);
	else if (value.trim() !== "") throw new Error("Not well-formed XML: text outside the root");
}

function readToken(reading: Reading, token: RegExpMatchArray): void {
	const [, cdata, end, start, attributes = "", empty, text, stray] = token;
	if (stray !== undefined) throw new Error("Not well-formed XML: a < that starts no tag");
	if (start !== undefined) {
		const opened = startTag(start, attributes, reading.stack.at(-1));
		if (empty === "/") finish(reading, close(opened));
		else reading.stack.push(opened);
	} else if (end !== undefined) endTag(reading, end);
	else if (cdata !== undefined) addText(reading, cdata);
	else if (text !== undefined) addText(reading, decode(text));
}

/** The root element of an XML document. */
export function parseXml(source: string): XmlElement {
	const reading: Reading = { stack: [] };
	for (const token of source.replace(/^\uFEFF/, "").matchAll(TOKENS)) readToken(reading, token);
	if (reading.stack.length > 0 || reading.root === undefined) {
		throw new Error("Not well-formed XML: an element is not closed, or there is none");
	}
	return reading.root;
}

/** The first element down `path`, element names joined by /, such as p:spPr/a:xfrm/a:off. */
export function find(element: XmlElement | undefined, path: string): XmlElement | undefined {
	let found = element;
	for (const step of path.split("/")) found = found?.children.find((child) => child.name === step);
	return found;
}

/** Every element down `path`: the elements its last step names under the first match of the steps before. */
export function findAll(element: XmlElement | undefined, path: string): XmlElement[] {
	const steps = path.split("/");
	const last = steps.pop() ?? "";
	const parent = steps.length === 0 ? element : find(element, steps.join("/"));
	return parent?.children.filter((child) => child.name === last) ?? [];
}

/** Every element named `name` below `element`, at any depth, in document order. */
export function descendants(element: XmlElement | undefined, name: string): XmlElement[] {
	if (element === undefined) return [];
	return element.children.flatMap((child) => [
		...(child.name === name ? [child] : []),
		...descendants(child, name),
	]);
}

/** All the text inside `element`: its own, then its children's in order, at any depth. */
export function textIn(element: XmlElement | undefined): string {
	if (element === undefined) return "";
	return element.text + element.children.map(textIn).join("");
}

/** An attribute as a number, or undefined when it is missing or not a number. */
export function numberAt(element: XmlElement | undefined, name: string): number | undefined {
	const value = element?.attributes[name];
	if (value === undefined || value.trim() === "" || Number.isNaN(Number(value))) return undefined;
	return Number(value);
}

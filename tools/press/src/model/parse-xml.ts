import type { XmlElement, XmlNode } from "./xml.ts";

/** Elements nested deeper than this are refused: no document needs them, and reading them could run out of stack. */
const MAX_DEPTH = 256;

const COMMENT = String.raw`<!--[\s\S]*?-->`;
const INSTRUCTION = String.raw`<\?[\s\S]*?\?>`;
const CDATA = String.raw`<!\[CDATA\[(?<data>[\s\S]*?)\]\]>`;
const CLOSE = String.raw`<\/(?<close>[^\s<>]+)\s*>`;
const OPEN = String.raw`<(?<open>[^\s<>/!?]+)(?<attributes>(?:[^<>"']|"[^"]*"|'[^']*')*)>`;
const TEXT = "(?<text>[^<]+)";
const TOKEN = [COMMENT, INSTRUCTION, CDATA, CLOSE, OPEN, TEXT].join("|");
const ATTRIBUTE = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const ENTITIES: Readonly<Record<string, string>> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
};

/** The character with a code point, as UTF-16 writes it. */
export function characterAt(code: number): string {
	const units =
		code < 0x10000
			? [code]
			: [0xd800 + ((code - 0x10000) >> 10), 0xdc00 + ((code - 0x10000) & 0x3ff)];
	const view = new DataView(new ArrayBuffer(units.length * 2));
	units.forEach((unit, index) => {
		view.setUint16(index * 2, unit, true);
	});
	return new TextDecoder("utf-16le", { ignoreBOM: true }).decode(view);
}

function decodeEntity(whole: string, name: string): string {
	if (!name.startsWith("#")) return ENTITIES[name] ?? whole;
	const code = name.startsWith("#x")
		? Number.parseInt(name.slice(2), 16)
		: Number.parseInt(name.slice(1), 10);
	return code >= 0 && code <= 0x10ffff ? characterAt(code) : whole;
}

function decodeText(text: string): string {
	return text.replaceAll("\r\n", "\n").replace(/&(#?\w+);/g, decodeEntity);
}

function parseAttributes(source: string): Record<string, string> {
	const pairs = [...source.matchAll(ATTRIBUTE)].map(
		([, name = "", double, single]) => [name, decodeText(double ?? single ?? "")] as const,
	);
	return Object.fromEntries(pairs);
}

interface OpenElement {
	readonly name: string;
	readonly attributes: Record<string, string>;
	readonly children: XmlNode[];
}

/** Collects a document's elements as its tokens arrive. */
class TreeBuilder {
	private readonly root: OpenElement = { name: "", attributes: {}, children: [] };
	private readonly open: OpenElement[] = [this.root];

	private get current(): OpenElement {
		return this.open.at(-1) ?? this.root;
	}

	add(node: XmlNode): void {
		this.current.children.push(node);
	}

	start(name: string, source: string): void {
		const started = { name, attributes: parseAttributes(source), children: [] };
		this.add(started);
		if (source.endsWith("/")) return;
		if (this.open.length > MAX_DEPTH) throw new Error("The XML is nested too deeply");
		this.open.push(started);
	}

	end(name: string): void {
		if (this.open.length === 1 || this.current.name !== name) {
			throw new Error(`The XML closes ${name}, which is not open`);
		}
		this.open.pop();
	}

	finish(): XmlElement {
		const roots = this.root.children.filter((node) => typeof node !== "string");
		const [root] = roots;
		if (root === undefined || roots.length > 1 || this.open.length > 1) {
			throw new Error("The XML does not hold one whole element");
		}
		return root;
	}
}

function addToken(tree: TreeBuilder, groups: Readonly<Record<string, string | undefined>>): void {
	if (groups.open !== undefined) tree.start(groups.open, groups.attributes ?? "");
	else if (groups.close !== undefined) tree.end(groups.close);
	else if (groups.data !== undefined) tree.add(groups.data);
	else if (groups.text !== undefined) tree.add(decodeText(groups.text));
}

function decodeBytes(bytes: Uint8Array): string {
	const [first, second] = bytes;
	if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
	if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(bytes);
	return new TextDecoder().decode(bytes);
}

/** Reads a part's bytes as XML. Throws when they are not well formed or declare a document type, which Office Open XML forbids. */
export function parseXml(bytes: Uint8Array): XmlElement {
	const source = decodeBytes(bytes);
	const tree = new TreeBuilder();
	const token = new RegExp(TOKEN, "y");
	while (token.lastIndex < source.length) {
		const match = token.exec(source);
		if (match === null) throw new Error("The XML is not well formed");
		addToken(tree, match.groups ?? {});
	}
	return tree.finish();
}

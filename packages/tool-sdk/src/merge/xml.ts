import { mergeLists } from "./lists.ts";
import { mergeWords } from "./words.ts";

/** A piece of an XML text. Its source is what the text had, so what nobody changed stays as it was. */
interface Node {
	/** The element's name, or what else it is: #text or #other. */
	kind: string;
	source: string;
	/** Of an element: the start tag's attributes and what is inside. */
	attributes: Map<string, string>;
	children: Node[];
	words?: Map<string, number>;
	total?: number;
}

const TOKEN =
	/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|[^<]+/y;
const ATTRIBUTE = /([^\s=]+)\s*=\s*("[^"]*"|'[^']*')/g;
/** Attributes that say which element one is, in the formats of office documents. */
const IDS = ["w14:paraId", "id", "Id", "r:id", "PartName", "Extension"];
/** A shape's id is on a child of its first child. */
const SHAPE_ID = /^<[^>]*>\s*<[^>]*>\s*<\w+:cNvPr\b[^>]*?\sid="(\d+)"/;

const piece = (kind: string, source: string): Node => ({
	kind,
	source,
	attributes: new Map(),
	children: [],
});

/** The elements read so far, and those not closed yet with where each starts. */
interface Reading {
	text: string;
	top: Node[];
	open: { node: Node; from: number }[];
}

function openTag([source, , kind = "", attributes = "", empty]: RegExpExecArray) {
	const node = piece(kind, source);
	for (const [, name = "", value = ""] of attributes.matchAll(ATTRIBUTE))
		node.attributes.set(name, value);
	return { node, closed: empty !== "" };
}

/** Ends the element read last. False when the end tag is another's. */
function closeTag(reading: Reading, kind: string, to: number): boolean {
	const last = reading.open.pop();
	if (last?.node.kind !== kind) return false;
	last.node.source = reading.text.slice(last.from, to);
	return true;
}

/** Takes in one piece, which ends at `to`. False when it does not belong there. */
function take(reading: Reading, match: RegExpExecArray, to: number): boolean {
	const [source, closes, opens] = match;
	if (closes !== undefined) return closeTag(reading, closes, to);
	const into = reading.open.at(-1)?.node.children ?? reading.top;
	if (opens === undefined) {
		into.push(piece(source.startsWith("<") ? "#other" : "#text", source));
		return true;
	}
	const { node, closed } = openTag(match);
	into.push(node);
	if (!closed) reading.open.push({ node, from: match.index });
	return true;
}

/** The pieces of an XML text, or undefined when it is not well-formed. */
export function parseXml(text: string): Node[] | undefined {
	const reading: Reading = { text, top: [], open: [] };
	const pattern = new RegExp(TOKEN);
	while (pattern.lastIndex < text.length) {
		const match = pattern.exec(text);
		if (match === null || !take(reading, match, pattern.lastIndex)) return undefined;
	}
	return reading.open.length === 0 ? reading.top : undefined;
}

function idOf(node: Node): string | undefined {
	for (const name of IDS) {
		const id = node.attributes.get(name);
		if (id !== undefined) return id;
	}
	return SHAPE_ID.exec(node.source)?.[1];
}

/** How often each word is in a piece, tags included. */
function wordsOf(node: Node): Map<string, number> {
	if (node.words !== undefined) return node.words;
	const words = new Map<string, number>();
	let total = 0;
	for (const [word] of node.source.matchAll(/[\p{L}\p{N}]+/gu)) {
		words.set(word, (words.get(word) ?? 0) + 1);
		total += 1;
	}
	node.words = words;
	node.total = total;
	return words;
}

/** How alike two pieces are: their words in common, or whether they have the same id. */
function likeness(a: Node, b: Node): number {
	if (a.kind !== b.kind) return 0;
	const [first, second] = [idOf(a), idOf(b)];
	if (first !== undefined || second !== undefined) return first === second ? 1 : 0;
	const [few, many] = [wordsOf(a), wordsOf(b)];
	let common = 0;
	for (const [word, count] of few) common += Math.min(count, many.get(word) ?? 0);
	return 0.01 + (0.99 * 2 * common) / Math.max(1, (a.total ?? 0) + (b.total ?? 0));
}

function mergeAttributes(base: Node, mine: Node, theirs: Node): string {
	const names = new Set([...theirs.attributes.keys(), ...mine.attributes.keys()]);
	return [...names]
		.map((name) => {
			const [was, my, their] = [base, mine, theirs].map((node) => node.attributes.get(name));
			const value = my === was ? their : my;
			return value === undefined ? "" : ` ${name}=${value}`;
		})
		.join("");
}

function mergeNode(base: Node, mine: Node, theirs: Node): Node {
	if (mine.source === base.source || mine.source === theirs.source) return theirs;
	if (theirs.source === base.source) return mine;
	if (base.kind === "#text")
		return piece("#text", mergeWords(base.source, mine.source, theirs.source));
	if (base.kind === "#other") return mine;
	const start = `<${base.kind}${mergeAttributes(base, mine, theirs)}`;
	const inside = joined(mergeNodes(base.children, mine.children, theirs.children));
	const node = piece(base.kind, inside === "" ? `${start}/>` : `${start}>${inside}</${base.kind}>`);
	return node;
}

const mergeNodes = (base: Node[], mine: Node[], theirs: Node[]): Node[] =>
	mergeLists(base, mine, theirs, {
		key: (node) => node.source,
		likeness,
		merge: mergeNode,
		unique: true,
	});

const joined = (nodes: Node[]) => nodes.map((node) => node.source).join("");

/**
 * Merges two versions of an XML text element by element, so that the result is well-formed whatever
 * the two changed. Undefined when one of the three is not XML.
 */
export function mergeXml(base: string, mine: string, theirs: string): string | undefined {
	if (![base, mine, theirs].every((text) => /^\s*</.test(text.slice(0, 100)))) return undefined;
	const [was, my, their] = [parseXml(base), parseXml(mine), parseXml(theirs)];
	if (was === undefined || my === undefined || their === undefined) return undefined;
	return joined(mergeNodes(was, my, their));
}

import { mergeStates } from "@openware/tool-sdk/merge";
import { ADDED_PARTS, ensurePart } from "./ensure-part.ts";
import { findPart, type OfficePackage, relatedPart, withPart } from "./package.ts";
import { parseXml } from "./parse-xml.ts";
import { partText } from "./part-text.ts";
import { reuseElements } from "./reuse-elements.ts";
import { childElements, withChildren, type XmlElement, xmlText } from "./xml.ts";

type Part = Uint8Array | XmlElement;

function textOf(path: string, part: Part): string | undefined {
	return part instanceof Uint8Array ? partText(path, part) : xmlText(part);
}

/** The text of a part that both sides changed, or undefined for one without any to merge, such as a picture. */
function mergedText(path: string, versions: readonly Part[]): string | undefined {
	const [base, mine, theirs] = versions.map((part) => textOf(path, part));
	if (base === undefined || mine === undefined || theirs === undefined) return undefined;
	return String(mergeStates(base, mine, theirs));
}

/** The three versions of a document that a merge has: what both sides had, and what each made of it. */
interface Versions {
	readonly base: OfficePackage;
	readonly mine: OfficePackage;
	readonly theirs: OfficePackage;
}

/** A part once two sides changed it, or undefined where either took it out. */
function partOf(path: string, { base, mine, theirs }: Versions): Part | undefined {
	const [was, my, their] = [base, mine, theirs].map(({ parts }) => parts.get(path));
	if (my === was) return their;
	if (their === was) return my;
	if (was === undefined) return my ?? their;
	if (my === undefined || their === undefined) return undefined;
	const text = mergedText(path, [was, my, their]);
	if (text === undefined) return my;
	const root = parseXml(new TextEncoder().encode(text));
	const before = findPart(theirs, path);
	return before === undefined ? root : reuseElements(before, root);
}

/** A part without what was added to it: a part of notes keeps the lines that part those from the text. */
function emptied(root: XmlElement): XmlElement {
	const isLine = ({ attributes }: XmlElement) => (attributes["w:type"] ?? "normal") !== "normal";
	return withChildren(
		root,
		childElements(root).filter((child) => isNote(child) && isLine(child)),
	);
}

function isNote({ name }: XmlElement): boolean {
	return name === "w:footnote" || name === "w:endnote";
}

/** A version that has an empty part of each kind that it lacks and `theirs` has. Taking back the first comment then leaves those that others wrote since. */
function withPartsOf(theirs: OfficePackage, version: OfficePackage): OfficePackage {
	const main = relatedPart(theirs, "", "officeDocument") ?? "";
	let whole = version;
	for (const kind of ADDED_PARTS) {
		const path = relatedPart(theirs, main, kind);
		const root = path === undefined ? undefined : findPart(theirs, path);
		if (root === undefined || relatedPart(version, main, kind) !== undefined) continue;
		const held = ensurePart(whole, main, kind);
		whole = withPart(held.pack, held.path, emptied(root));
	}
	return whole;
}

/** The package with what two packages, both made from `base`, changed. Where they changed the same thing, it is as in `mine`. */
export function mergePackages(
	base: OfficePackage,
	mine: OfficePackage,
	theirs: OfficePackage,
): OfficePackage {
	const versions = { base: withPartsOf(theirs, base), mine: withPartsOf(theirs, mine), theirs };
	const parts = new Map<string, Part>();
	for (const path of new Set([...theirs.parts.keys(), ...versions.mine.parts.keys()])) {
		const part = partOf(path, versions);
		if (part !== undefined) parts.set(path, part);
	}
	return { parts };
}

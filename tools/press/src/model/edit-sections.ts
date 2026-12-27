import type { PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs, changeProperties, type ParagraphChange } from "./change-paragraphs.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { withProperty } from "./properties.ts";
import type { Section } from "./sections.ts";
import type { ParagraphBlock } from "./stories.ts";
import { childElements, element, withChildren, type XmlElement } from "./xml.ts";

/** The elements that tie a header or a footer to a section. */
const REFERENCES = ["w:headerReference", "w:footerReference"];

/** The elements that the schema has before a section's w:type. */
const BEFORE_TYPE = [...REFERENCES, "w:footnotePr", "w:endnotePr"];

/** A body with another w:sectPr for its last section. */
function withLastSetup(root: XmlElement, setup: XmlElement): XmlElement {
	const children = childElements(root).map((child) => {
		if (child.name !== "w:body") return child;
		const others = childElements(child).filter((each) => each.name !== "w:sectPr");
		return withChildren(child, [...others, setup]);
	});
	return withChildren(root, children);
}

/** The document's package with other page setups, each a w:sectPr by the number of the paragraph that ends its section. */
function withSetups(
	document: OpenDocument,
	setups: ReadonlyMap<number, XmlElement>,
): OfficePackage {
	const { body, main } = document;
	const changes = new Map<ParagraphBlock, ParagraphChange>();
	for (const [last, setup] of setups) {
		const paragraph = body.paragraphs[last - 1];
		if (paragraph === undefined) continue;
		changes.set(paragraph, (before) => changeProperties(before, (own) => withProperty(own, setup)));
	}
	const pack = changeParagraphs(document, changes);
	const last = setups.get(Number.POSITIVE_INFINITY);
	return last === undefined
		? pack
		: withPart(pack, main, withLastSetup(readPart(pack, main), last));
}

/** The document's package with the page setup of some of its sections, each a w:sectPr, changed. */
export function changeSections(
	document: OpenDocument,
	sections: readonly Section[],
	change: (setup: XmlElement, section: Section) => XmlElement,
): OfficePackage {
	const setups = sections.map((section) => {
		const setup = section.element ?? element("w:sectPr");
		return [section.last, change(setup, section)] as const;
	});
	return withSetups(document, new Map(setups));
}

/** A section's setup, a w:sectPr, that starts as `start` says, a value of w:type. */
export function withStart(setup: XmlElement, start: string): XmlElement {
	return withProperty(setup, element("w:type", { "w:val": start }));
}

/** The setup of a section that goes on after one with `setup`: its headers linked to that one's and its page numbers going on. */
function followingSetup(setup: XmlElement, start: string): XmlElement {
	const own = childElements(setup).filter(
		({ name }) => !REFERENCES.includes(name) && name !== "w:type",
	);
	const settings = own.map((each) => {
		if (each.name !== "w:pgNumType") return each;
		const { "w:start": _, ...attributes } = each.attributes;
		return { ...each, attributes };
	});
	return withChildren(setup, [
		...settings.filter(({ name }) => BEFORE_TYPE.includes(name)),
		element("w:type", { "w:val": start }),
		...settings.filter(({ name }) => !BEFORE_TYPE.includes(name)),
	]);
}

/**
 * Ends a section with the body's paragraph `number`, which ends none yet. The section after it
 * starts as `start` says, a value of w:type, and has the page setup of the one before.
 */
export function endSection(document: OpenDocument, number: number, start: string): OfficePackage {
	const section = document.sections.find(({ last }) => last >= number);
	const setup = section?.element ?? element("w:sectPr");
	return withSetups(
		document,
		new Map([
			[number, setup],
			[section?.last ?? Number.POSITIVE_INFINITY, followingSetup(setup, start)],
		]),
	);
}

/** The references to the headers and footers that the last of some sections shows, as each takes what it lacks from the one before. */
function shownReferences(sections: readonly Section[]): XmlElement[] {
	const shown = new Map<string, XmlElement>();
	for (const reference of sections.flatMap((section) => childElements(section.element))) {
		if (!REFERENCES.includes(reference.name)) continue;
		const kind = reference.attributes["w:type"] ?? "default";
		shown.set(`${reference.name} ${kind}`, reference);
	}
	return [...shown.values()];
}

/**
 * The document with the headers and footers of the sections that end in a range, which is about to
 * be replaced, in the section after them where that one is linked to theirs.
 */
export function keepShownHeaders(document: OpenDocument, range: PressRange): OpenDocument {
	const { sections } = document;
	if (range.in !== null || range.paragraph === range.to) return document;
	const first = sections.findIndex(({ last }) => last >= range.paragraph);
	const at = sections.findIndex(({ last }) => last >= range.to);
	const next = sections[at];
	if (next === undefined || shownReferences(sections.slice(first, at)).length === 0) {
		return document;
	}
	const setup = next.element ?? element("w:sectPr");
	const own = childElements(setup).filter(({ name }) => !REFERENCES.includes(name));
	const references = shownReferences(sections.slice(first, at + 1));
	const joined = withChildren(setup, [...references, ...own]);
	return openDocument(withSetups(document, new Map([[next.last, joined]])));
}

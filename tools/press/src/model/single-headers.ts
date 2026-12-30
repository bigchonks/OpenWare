import { changeSections } from "./edit-sections.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import type { Section } from "./sections.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** What tells the headers and footers of a section apart: which side of the page they are on, and which pages. Undefined for anything else in its setup. */
function headerKey({ name, attributes }: XmlElement): string | undefined {
	const isHeader = name === "w:headerReference" || name === "w:footerReference";
	return isHeader ? `${name} ${attributes["w:type"] ?? "default"}` : undefined;
}

/** A section's setup with one header or footer of each kind, the last, which is the one that shows. */
function withSingle(setup: XmlElement): XmlElement {
	const children = childElements(setup);
	const last = new Map(children.map((child) => [headerKey(child), child]));
	const kept = children.filter((child) => {
		const key = headerKey(child);
		return key === undefined || last.get(key) === child;
	});
	return kept.length === children.length ? setup : withChildren(setup, kept);
}

function hasDouble({ element }: Section): boolean {
	return element !== undefined && withSingle(element) !== element;
}

/** The document's package where no section has two headers of one kind, as it has once two people each gave it one. */
export function withSingleHeaders(document: OpenDocument): OfficePackage {
	const doubled = document.sections.filter(hasDouble);
	return doubled.length === 0 ? document.pack : changeSections(document, doubled, withSingle);
}

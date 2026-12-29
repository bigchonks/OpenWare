import { USUAL_DEFAULTS } from "./built-in-styles.ts";
import { customStyleSets } from "./custom-style-sets.ts";
import { documentVariable, withDocumentVariable } from "./document-variables.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { readParagraphLook } from "./paragraph-look.ts";
import { parseXml } from "./parse-xml.ts";
import { propertiesOf } from "./properties.ts";
import { defaultsLike, readDefaults } from "./style-defaults.ts";
import { stylesRoot } from "./style-set-format.ts";
import { isStyleSetName, USUAL_SET } from "./style-sets.ts";
import { element, findChild, type XmlElement, xmlText } from "./xml.ts";

/** Where a document keeps the name of its style set, and the spacing that the set gives its paragraphs. */
const NAME = "PressStyleSet";
const SPACING = "PressStyleSetSpacing";

type Holder = Pick<OpenDocument, "pack" | "main">;

/** The spacing that a w:pPr sets, as the state tells it, to compare it with another one's. */
function spacingOf(paragraph: XmlElement) {
	return readParagraphLook(propertiesOf(paragraph)).spacing;
}

/** Whether two w:pPr give paragraphs the same spacing. */
export function isSameSpacing(one: XmlElement, other: XmlElement): boolean {
	return JSON.stringify(spacingOf(one)) === JSON.stringify(spacingOf(other));
}

/** Whether a document that names no style set has the defaults of a new one. */
function hasUsualDefaults(document: OpenDocument): boolean {
	const own = readDefaults(stylesRoot(document));
	const usual = defaultsLike(USUAL_DEFAULTS);
	const sizeOf = (text: XmlElement) => findChild(text, "w:sz")?.attributes["w:val"];
	return isSameSpacing(own.paragraph, usual.paragraph) && sizeOf(own.text) === sizeOf(usual.text);
}

/** The name of the style set that the document is in, which may be one that this device does not have, or "" for none. */
export function notedName(document: OpenDocument): string {
	const name = documentVariable(document.pack, document.main, NAME);
	return name ?? (hasUsualDefaults(document) ? USUAL_SET : "");
}

/** The name of the document's style set, or null where Press has none that it is in. */
export function styleSetName(document: OpenDocument): string | null {
	const name = notedName(document);
	return isStyleSetName(name) || customStyleSets().has(name) ? name : null;
}

/** The w:pPr with the spacing that a document has kept as its set's, or undefined where it holds none that can be read. */
function readSpacing(kept: string | undefined): XmlElement | undefined {
	if (kept === undefined) return undefined;
	try {
		const spacing = parseXml(new TextEncoder().encode(kept));
		return spacing.name === "w:spacing" ? element("w:pPr", {}, [spacing]) : undefined;
	} catch {
		return undefined;
	}
}

/** A w:pPr with the spacing that the document's style set gives paragraphs, whichever was chosen for the document since. */
export function setSpacing(document: OpenDocument): XmlElement {
	const kept = readSpacing(documentVariable(document.pack, document.main, SPACING));
	return kept ?? readDefaults(stylesRoot(document)).paragraph;
}

/** The package that tells which style set the document is in, and the spacing that this gives paragraphs. */
export function withSetNoted(
	{ pack, main }: Holder,
	name: string,
	paragraph: XmlElement,
): OfficePackage {
	const spacing = findChild(paragraph, "w:spacing") ?? element("w:spacing");
	const named = withDocumentVariable(pack, main, { name: NAME, value: name });
	return withDocumentVariable(named, main, { name: SPACING, value: xmlText(spacing) });
}

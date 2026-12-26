import { ensurePart } from "./ensure-part.ts";
import { defaultStyle, freeId } from "./ensure-style.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import type { GivenSettings } from "./paragraph-arguments.ts";
import { readParagraphLook } from "./paragraph-look.ts";
import { settingsOf, withSettings, withTyped } from "./paragraph-settings.ts";
import { propertiesOf } from "./properties.ts";
import { readStyles } from "./styles.ts";
import { childElements, childrenNamed, element, withChildren, type XmlElement } from "./xml.ts";

/** The parts of a style that the schema has after its paragraph properties. */
const AFTER_PARAGRAPH = ["w:rPr", "w:tblPr", "w:trPr", "w:tcPr", "w:tblStylePr"];

/** The styles of a document with the one that paragraphs have when they name none, which is Normal. */
function withDefaultStyle(root: XmlElement): { root: XmlElement; id: string } {
	const styles = childrenNamed(root, "w:style");
	const known = defaultStyle(styles, "paragraph");
	if (known !== undefined) return { root, id: known };
	const id = freeId(styles, "Normal");
	const attributes = { "w:type": "paragraph", "w:default": 1, "w:styleId": id };
	const style = element("w:style", attributes, [element("w:name", { "w:val": "Normal" })]);
	return { root: withChildren(root, [...root.children, style]), id };
}

/** A style with its paragraph properties changed. */
function withParagraphProperties(
	style: XmlElement,
	change: (own: XmlElement) => XmlElement,
): XmlElement {
	const children = childElements(style);
	const own = children.find(({ name }) => name === "w:pPr") ?? element("w:pPr");
	const others = children.filter(({ name }) => name !== "w:pPr");
	const after = others.findIndex(({ name }) => AFTER_PARAGRAPH.includes(name));
	const at = after < 0 ? others.length : after;
	return withChildren(style, [...others.slice(0, at), change(own), ...others.slice(at)]);
}

/** The document's package with some of the Paragraph dialog's settings in its Normal style. */
export function withNormalSettings(
	{ pack, main }: Pick<OpenDocument, "pack" | "main">,
	wanted: GivenSettings,
): OfficePackage {
	const { pack: holder, path } = ensurePart(pack, main, "styles");
	const { root, id } = withDefaultStyle(readPart(holder, path));
	const none = propertiesOf(undefined);
	const inForce = readStyles(root).paragraph(none, { table: undefined, level: none });
	const before = settingsOf(readParagraphLook(inForce));
	const after = withTyped(before, wanted);
	const children = root.children.map((child) => {
		const isNormal = typeof child !== "string" && child.attributes["w:styleId"] === id;
		if (!isNormal) return child;
		return withParagraphProperties(child, (own) => withSettings(own, before, after));
	});
	return withPart(holder, path, withChildren(root, children));
}

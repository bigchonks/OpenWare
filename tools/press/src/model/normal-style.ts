import type { Arguments } from "./command.ts";
import { ensurePart } from "./ensure-part.ts";
import { defaultStyle, freeId } from "./ensure-style.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import type { GivenSettings } from "./paragraph-arguments.ts";
import { readParagraphLook } from "./paragraph-look.ts";
import { settingsOf, withSettings, withTyped } from "./paragraph-settings.ts";
import { propertiesOf } from "./properties.ts";
import { readStyles } from "./styles.ts";
import { readTextLook } from "./text-look.ts";
import { textSettings, withTextSettings } from "./text-settings.ts";
import { childElements, childrenNamed, element, withChildren, type XmlElement } from "./xml.ts";

/** The formatting that a style holds, in the order of the schema. */
const PARTS = ["w:pPr", "w:rPr", "w:tblPr", "w:trPr", "w:tcPr", "w:tblStylePr"];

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

/** A style with its properties of paragraphs or of text changed. */
function withStyleProperties(
	style: XmlElement,
	part: "w:pPr" | "w:rPr",
	change: (own: XmlElement) => XmlElement,
): XmlElement {
	const children = childElements(style);
	const own = children.find(({ name }) => name === part) ?? element(part);
	const others = children.filter(({ name }) => name !== part);
	const later = PARTS.slice(PARTS.indexOf(part) + 1);
	const after = others.findIndex(({ name }) => later.includes(name));
	const at = after < 0 ? others.length : after;
	return withChildren(style, [...others.slice(0, at), change(own), ...others.slice(at)]);
}

/** The part of a document with its styles, to change that of Normal in. */
function openNormal({ pack, main }: Pick<OpenDocument, "pack" | "main">) {
	const { pack: holder, path } = ensurePart(pack, main, "styles");
	const { root, id } = withDefaultStyle(readPart(holder, path));
	return {
		id,
		styles: readStyles(root),
		/** The package with a part of Normal changed. */
		changed(part: "w:pPr" | "w:rPr", change: (own: XmlElement) => XmlElement): OfficePackage {
			const children = root.children.map((child) => {
				const isNormal = typeof child !== "string" && child.attributes["w:styleId"] === id;
				return isNormal ? withStyleProperties(child, part, change) : child;
			});
			return withPart(holder, path, withChildren(root, children));
		},
	};
}

/** The document's package with some of the Paragraph dialog's settings in its Normal style. */
export function withNormalSettings(
	document: Pick<OpenDocument, "pack" | "main">,
	wanted: GivenSettings,
): OfficePackage {
	const normal = openNormal(document);
	const none = propertiesOf(undefined);
	const inForce = normal.styles.paragraph(none, { table: undefined, level: none });
	const before = settingsOf(readParagraphLook(inForce));
	const after = withTyped(before, wanted);
	return normal.changed("w:pPr", (own) => withSettings(own, before, after));
}

/** The document's package with some of the Font dialog's settings in its Normal style. The font and the size are always written, the others where text is not so already. */
export function withNormalFont(
	document: Pick<OpenDocument, "pack" | "main" | "looks">,
	{ font, size, ...others }: Arguments,
): OfficePackage {
	const normal = openNormal(document);
	const { theme } = document.looks;
	const textOf = (style: string | undefined) =>
		normal.styles.text(propertiesOf(undefined), { table: undefined, style });
	const inForce = textOf(normal.id);
	const look = readTextLook(inForce, theme);
	const styled = readTextLook(textOf(undefined), theme);
	const settings = [
		...textSettings({ font, size }, theme),
		...textSettings(others, theme).filter((setting) => !setting.fits(look, inForce)),
	];
	return normal.changed("w:rPr", (own) => withTextSettings(settings, { own, look, styled }));
}

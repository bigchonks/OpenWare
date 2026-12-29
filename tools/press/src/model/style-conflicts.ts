import { differingProperties, PLAIN } from "./differing-properties.ts";
import type { Looks } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import { type Properties, propertiesOf } from "./properties.ts";
import { element, type XmlElement } from "./xml.ts";

const STYLE_NAMES = new Set(["w:pStyle", "w:rStyle", "w:tblStyle"]);

const NOTHING_SET: Properties = propertiesOf(undefined);

/** The ids of the styles that elements and all inside them name. */
function stylesNamed(elements: readonly XmlElement[]): string[] {
	return elements.flatMap(({ name, attributes, children }) => {
		const inside = children.filter((child) => typeof child !== "string");
		const own = STYLE_NAMES.has(name) ? [attributes["w:val"] ?? ""] : [];
		return [...own, ...stylesNamed(inside)];
	});
}

/** What a style, by its id, gives a paragraph, its text and a table. */
function givenBy({ styles, theme }: Looks, id: string) {
	const own = propertiesOf(element("w:pPr", {}, [element("w:pStyle", { "w:val": id })]));
	const paragraph = styles.paragraph(own, { table: undefined, level: NOTHING_SET });
	const text = styles.text(NOTHING_SET, { table: undefined, style: id });
	return {
		paragraph: { properties: paragraph, theme },
		text: { properties: text, theme },
		table: { properties: styles.table(id, "w:tblPr"), theme },
	};
}

/** Whether a style that both documents have looks different in them. */
function differs(origin: Looks, target: Looks, id: string): boolean {
	const same = target.styles.idNamed(origin.styles.nameOf(id) ?? "");
	if (same === undefined) return false;
	const [there, here] = [givenBy(origin, id), givenBy(target, same)];
	return [
		differingProperties(there.paragraph, here.paragraph, PLAIN.paragraph),
		differingProperties(there.text, here.text, PLAIN.text),
		differingProperties(there.table, here.table, NOTHING_SET),
	].some((differing) => differing.length > 0);
}

/** Whether a style that blocks of another document use looks different in this one, by itself or by the theme. */
export function hasStyleConflict(
	origin: OpenDocument,
	target: OpenDocument,
	blocks: readonly XmlElement[],
): boolean {
	const usual = origin.looks.styles.paragraphDefault ?? "";
	const used = new Set([usual, ...stylesNamed(blocks)]);
	return [...used].some((id) => differs(origin.looks, target.looks, id));
}

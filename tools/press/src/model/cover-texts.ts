import { COVER_DESIGNS, type CoverField } from "./cover-designs.ts";
import { replaceStretch } from "./edit-inline.ts";
import { promptOf } from "./header-designs.ts";
import { contentOf, readElements, readInline } from "./inline.ts";
import { paragraphWith, propertiesIn } from "./paragraph-parts.ts";
import { childElements, childrenNamed, findChild, type XmlElement } from "./xml.ts";

/** What was typed on a cover page, which another design takes over. */
export interface CoverTexts {
	readonly fields: ReadonlyMap<CoverField, string>;
	/** The paragraphs with text that are none of the fields. */
	readonly others: readonly XmlElement[];
}

/** The order of the fields on a cover page that does not tell its design. */
const USUAL_ORDER: readonly CoverField[] = ["title", "subtitle", "author", "date"];

/** A page break or an object in the text of a paragraph. */
const NO_TEXT = /[\f\uFFFC]/;

/** The content controls to fill in that an element holds, each with its field. */
function controlsIn(holder: XmlElement): (readonly [CoverField, XmlElement])[] {
	return childElements(holder).flatMap((child) => {
		const prompt = promptOf(child);
		if (prompt === undefined || prompt === "text") return controlsIn(child);
		return [[prompt, child] as const];
	});
}

/** The fields in the order that the design of a cover page has them. */
function orderOf(cover: XmlElement): readonly CoverField[] {
	const name = findChild(cover, "w:sdtPr/w:tag")?.attributes["w:val"];
	const [, design] = COVER_DESIGNS.find(([each]) => each === name) ?? [];
	return design?.texts.map(({ field }) => field) ?? USUAL_ORDER;
}

/** The text of some elements without what is deleted, objects and page breaks. */
function textOf(elements: readonly XmlElement[]): string {
	const left = readElements(elements).pieces.filter(({ change }) => change !== "deleted");
	const text = left.map((piece) => piece.text).join("");
	return text.split(NO_TEXT).join("").trim();
}

/** The text typed into a paragraph, without a prompt that it still shows. */
function typedText(paragraph: XmlElement): string {
	const prompts = controlsIn(paragraph)
		.map(([, control]) => control)
		.filter((control) => findChild(control, "w:sdtPr/w:showingPlcHdr") !== undefined);
	return prompts
		.reduce(
			(text, prompt) => text.replace(textOf([prompt]), () => ""),
			textOf(contentOf(paragraph)),
		)
		.trim();
}

/** A paragraph without its page breaks and the objects in it. */
function textAlone(paragraph: XmlElement): XmlElement {
	const { text, spans } = readInline(paragraph);
	const from = text.search(NO_TEXT);
	if (from < 0) return paragraph;
	const content = replaceStretch(spans, { from, to: from + 1 }, []);
	return textAlone(paragraphWith(paragraph.attributes, propertiesIn(paragraph), content));
}

/** Tells which field each paragraph of a cover page is. One whose control was typed over or deleted is told by where it stands. */
class FieldFinder {
	/** The fields that have not come yet, in their order. */
	private left: readonly CoverField[];
	private readonly controlled: ReadonlySet<CoverField>;

	constructor(cover: XmlElement) {
		this.left = orderOf(cover);
		this.controlled = new Set(controlsIn(cover).map(([field]) => field));
	}

	fieldOf(paragraph: XmlElement): CoverField | undefined {
		const [next] = this.left;
		const [[own] = []] = controlsIn(paragraph);
		const isFree = next !== undefined && !this.controlled.has(next);
		const field = own ?? (isFree ? next : undefined);
		if (field !== undefined) this.left = this.left.slice(this.left.indexOf(field) + 1);
		return field;
	}
}

/** Reads what was typed on a cover page, the w:sdt that holds it. */
export function coverTexts(cover: XmlElement): CoverTexts {
	const finder = new FieldFinder(cover);
	const fields = new Map<CoverField, string>();
	const others: XmlElement[] = [];
	for (const paragraph of childrenNamed(findChild(cover, "w:sdtContent"), "w:p")) {
		const field = finder.fieldOf(paragraph);
		const text = typedText(paragraph);
		if (field !== undefined) fields.set(field, `${fields.get(field) ?? ""} ${text}`.trim());
		else if (text !== "") others.push(textAlone(paragraph));
	}
	return { fields, others };
}

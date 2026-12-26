import { characterAt } from "./parse-xml.ts";
import { childElements, findChild, textInside, type XmlElement } from "./xml.ts";

/** An element that stands in a paragraph, with the characters it takes there. */
export interface Span {
	readonly element: XmlElement;
	readonly start: number;
	readonly end: number;
	/** What stands in it, for an element that holds others, such as a run or a link. */
	readonly children: readonly Span[];
}

/** A field that text is the result of. */
interface FieldResult {
	/** Its instruction, such as PAGE. */
	readonly code: string;
	/** The offset that its result starts at. */
	readonly start: number;
}

/** One element of a run and the text it shows. */
export interface Piece {
	readonly start: number;
	readonly text: string;
	/** The element itself, such as w:t or w:drawing. */
	readonly element: XmlElement;
	/** The w:r that holds it, or undefined for an equation. */
	readonly run: XmlElement | undefined;
	readonly inLink: boolean;
	/** Whether it is one of the large letters that a paragraph starts with. */
	readonly inDropCap: boolean;
	readonly change: "none" | "inserted" | "deleted";
	/** The innermost field whose result it is a part of. */
	readonly field: FieldResult | undefined;
}

/** What a paragraph holds. */
export interface Inline {
	readonly spans: readonly Span[];
	readonly pieces: readonly Piece[];
	/** Its text, each character counting one offset as the state writes it. */
	readonly text: string;
	/** Whether an element of it holds a drop cap, wherever that stands. */
	readonly holdsDropCap: boolean;
}

/** What holds the letters of a drop cap in their paragraph while the document is open, with the properties of the paragraph that the file keeps them in. */
export const DROP_CAP = "press:dropCap";

/** What an object, an equation or a note's mark counts as in the text. */
export const OBJECT = "\uFFFC";

const HOLDERS = new Set([
	"w:sdt",
	"w:sdtContent",
	"w:customXml",
	"w:smartTag",
	"w:dir",
	"w:bdo",
	"w:hyperlink",
	DROP_CAP,
	"w:fldSimple",
	"w:ins",
	"w:moveTo",
	"w:del",
	"w:moveFrom",
	"m:oMathPara",
	"mc:AlternateContent",
	"mc:Choice",
]);

const DELETIONS = new Set(["w:del", "w:moveFrom"]);
const INSERTIONS = new Set(["w:ins", "w:moveTo"]);

/** What holds the code of a field, the second one that of a deleted field. */
const CODES = new Set(["w:instrText", "w:delInstrText"]);

const CHARACTERS: Readonly<Record<string, string>> = {
	"w:tab": "\t",
	"w:ptab": "\t",
	"w:cr": "\v",
	"w:noBreakHyphen": "\u2011",
	"w:softHyphen": "\u00AD",
	"w:footnoteReference": OBJECT,
	"w:endnoteReference": OBJECT,
	"w:footnoteRef": OBJECT,
	"w:endnoteRef": OBJECT,
	"m:oMath": OBJECT,
};

/** The character a w:sym stands for; one that is none counts as an unknown character. */
function symbolText(element: XmlElement): string {
	const code = Number.parseInt(element.attributes["w:char"] ?? "", 16);
	return code > 0 && code <= 0xffff ? characterAt(code) : "\uFFFD";
}

function isFloating(element: XmlElement): boolean {
	if (element.name === "w:drawing") return childElements(element)[0]?.name !== "wp:inline";
	return childElements(element).some((each) =>
		/position:\s*absolute/.test(each.attributes.style ?? ""),
	);
}

/** The text an element of a run shows. */
function textOf(element: XmlElement): string {
	switch (element.name) {
		case "w:t":
		case "w:delText":
			return textInside(element);
		case "w:sym":
			return symbolText(element);
		case "w:br":
			return ["page", "column"].includes(element.attributes["w:type"] ?? "") ? "\f" : "\v";
		case "w:drawing":
		case "w:pict":
		case "w:object":
			return isFloating(element) ? "" : OBJECT;
		default:
			return CHARACTERS[element.name] ?? "";
	}
}

/** The elements that stand in an element's place: an alternative's first choice stands for all. */
function standing(element: XmlElement): XmlElement[] {
	if (element.name !== "mc:AlternateContent") return childElements(element);
	const choice = findChild(element, "mc:Choice");
	return choice === undefined ? [] : [choice];
}

interface Around {
	readonly run: XmlElement | undefined;
	readonly inLink: boolean;
	readonly inDropCap: boolean;
	readonly change: Piece["change"];
	readonly field: FieldResult | undefined;
}

/** A field made of marks, as far as it is read. */
interface OpenField {
	code: string;
	/** Undefined until the result begins. */
	result: FieldResult | undefined;
}

/** Reads a paragraph from left to right, leaving out the codes of its fields. */
class Reader {
	readonly pieces: Piece[] = [];
	holdsDropCap = false;
	private offset = 0;
	/** The fields made of marks around the place read, the innermost last. */
	private readonly fields: OpenField[] = [];

	read(elements: readonly XmlElement[], around: Around): Span[] {
		return elements.map((element) => this.span(element, around));
	}

	private span(element: XmlElement, around: Around): Span {
		const start = this.offset;
		const children = this.children(element, around);
		if (children.length === 0) this.leaf(element, around);
		return { element, start, end: this.offset, children };
	}

	private children(element: XmlElement, around: Around): Span[] {
		if (element.name === "w:r") return this.read(standing(element), { ...around, run: element });
		if (!HOLDERS.has(element.name)) return [];
		let { inLink, inDropCap, change, field } = around;
		if (element.name === "w:fldSimple") {
			field = { code: element.attributes["w:instr"] ?? "", start: this.offset };
		}
		if (element.name === "w:hyperlink") inLink = true;
		if (element.name === DROP_CAP) {
			inDropCap = true;
			this.holdsDropCap = true;
		}
		if (INSERTIONS.has(element.name)) change = "inserted";
		if (DELETIONS.has(element.name)) change = "deleted";
		return this.read(standing(element), { ...around, inLink, inDropCap, change, field });
	}

	private leaf(element: XmlElement, around: Around): void {
		if (element.name === "w:fldChar") this.fieldMark(element.attributes["w:fldCharType"]);
		if (CODES.has(element.name)) this.readCode(textInside(element));
		if (this.fields.some(({ result }) => result === undefined)) return;
		const text = textOf(element);
		if (text === "" && element.name !== "w:drawing") return;
		const field = this.fields.at(-1)?.result ?? around.field;
		this.pieces.push({ ...around, element, text, start: this.offset, field });
		this.offset += text.length;
	}

	private readCode(code: string): void {
		const field = this.fields.at(-1);
		if (field !== undefined && field.result === undefined) field.code += code;
	}

	private fieldMark(kind: string | undefined): void {
		if (kind === "begin") this.fields.push({ code: "", result: undefined });
		if (kind === "end") this.fields.pop();
		const field = this.fields.at(-1);
		if (kind === "separate" && field !== undefined) {
			field.result = { code: field.code, start: this.offset };
		}
	}
}

/** Reads elements that stand in a paragraph. */
export function readElements(elements: readonly XmlElement[]): Inline {
	const reader = new Reader();
	const plain = { inLink: false, inDropCap: false, change: "none" } as const;
	const outside: Around = { ...plain, run: undefined, field: undefined };
	const spans = reader.read(elements, outside);
	const { pieces, holdsDropCap } = reader;
	return { spans, pieces, text: pieces.map((piece) => piece.text).join(""), holdsDropCap };
}

const read = new WeakMap<XmlElement, Inline>();

/** What a paragraph holds, without its properties. */
export function readInline(paragraph: XmlElement): Inline {
	const known = read.get(paragraph);
	if (known !== undefined) return known;
	const inline = readElements(contentOf(paragraph));
	read.set(paragraph, inline);
	return inline;
}

/** The elements that stand in a paragraph. */
export function contentOf(paragraph: XmlElement): XmlElement[] {
	return childElements(paragraph).filter((each) => each.name !== "w:pPr");
}

/** Elements that stand in a paragraph with all that stand in them, in the order of the text. */
export function spansWithin(spans: readonly Span[]): Span[] {
	return spans.flatMap((span) => [span, ...spansWithin(span.children)]);
}

/** Whether what an element holds was deleted while changes were tracked. */
export function isDeletion({ name }: XmlElement): boolean {
	return DELETIONS.has(name);
}

/** Whether text can be typed inside an element without leaving it, as in a link. */
export function takesText({ element }: Pick<Span, "element">): boolean {
	return (
		HOLDERS.has(element.name) &&
		!DELETIONS.has(element.name) &&
		!["mc:AlternateContent", "mc:Choice", "m:oMathPara"].includes(element.name)
	);
}

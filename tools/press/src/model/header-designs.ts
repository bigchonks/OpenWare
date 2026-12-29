import { t } from "../text.ts";
import { coreProperty } from "./core-properties.ts";
import { textRuns } from "./edit-inline.ts";
import { fieldRuns } from "./field-runs.ts";
import type { HeaderSide } from "./header-place.ts";
import type { OfficePackage } from "./package.ts";
import { asInserted } from "./tracked-inline.ts";
import { twipsOf } from "./units.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** The theme colours that the designs use as files name them, with the names that a theme has them by. */
export const DESIGN_COLOURS = {
	text1: "dark1",
	text2: "dark2",
	background1: "light1",
	accent1: "accent1",
} as const;

type DesignColour = keyof typeof DESIGN_COLOURS;

/** How the text of a design looks. */
interface DesignLook {
	readonly size: number;
	readonly colour: DesignColour;
	readonly bold?: boolean;
	readonly capitals?: boolean;
	/** Points added between its characters. */
	readonly spread?: number;
	/** The colour behind its characters. */
	readonly shade?: DesignColour;
}

/** A piece of a design's text: words of its own, something to fill in, or a field. */
export type DesignPiece = { readonly look?: Partial<DesignLook> } & (
	| { readonly kind: "text"; readonly text: () => string }
	| { readonly kind: "prompt"; readonly prompt: Prompt }
	| { readonly kind: "field"; readonly code: "PAGE" | "NUMPAGES" }
);

/** Which margin, or the middle between them, a part of a design stands at. */
type DesignPlace = "left" | "center" | "right";

/** A line drawn beside a design's text or, with `isAround`, on all its sides. */
interface DesignLine {
	readonly width: number;
	readonly colour: DesignColour;
	readonly isAround?: boolean;
}

/** A header or footer that Press offers: one paragraph with parts at its margins. */
export interface HeaderDesign {
	/** What the gallery calls it. */
	name(): string;
	readonly parts: readonly { readonly at: DesignPlace; readonly pieces: readonly DesignPiece[] }[];
	readonly look: DesignLook;
	/** Drawn below a header's text and above a footer's. */
	readonly line?: DesignLine;
	readonly fill?: DesignColour;
}

/** Something to fill in. */
interface PromptKind {
	/** What it reads until something is typed over it. */
	text(): string;
	/** The property of the document that it shows where that is set, and the place other programs find it at. */
	readonly property?: { readonly name: string; readonly path: string };
}

const PROMPTS = {
	text: { text: () => t("headers.type-here") },
	title: {
		text: () => t("headers.document-title"),
		property: { name: "dc:title", path: "/ns1:coreProperties[1]/ns0:title[1]" },
	},
	subtitle: { text: () => t("cover-pages.subtitle") },
	author: {
		text: () => t("headers.author"),
		property: { name: "dc:creator", path: "/ns1:coreProperties[1]/ns0:creator[1]" },
	},
	date: { text: () => t("headers.date") },
} as const satisfies Readonly<Record<string, PromptKind>>;

export type Prompt = keyof typeof PROMPTS;

const PLAIN: DesignLook = { size: 11, colour: "text1" };

const TYPE_HERE: DesignPiece = { kind: "prompt", prompt: "text" };
const TITLE: DesignPiece = { kind: "prompt", prompt: "title" };
const PAGE: DesignPiece = { kind: "field", code: "PAGE" };

export const HEADER_DESIGNS = {
	Blank: {
		name: () => t("headers.blank"),
		look: PLAIN,
		parts: [{ at: "left", pieces: [TYPE_HERE] }],
	},
	"Blank (Three Columns)": {
		name: () => t("headers.three-columns"),

		look: PLAIN,
		parts: [
			{ at: "left", pieces: [TYPE_HERE] },
			{ at: "center", pieces: [TYPE_HERE] },
			{ at: "right", pieces: [TYPE_HERE] },
		],
	},
	Rule: {
		name: () => t("headers.rule"),

		look: PLAIN,
		parts: [
			{ at: "left", pieces: [TITLE] },
			{ at: "right", pieces: [PAGE] },
		],
		line: { width: 0.5, colour: "text1" },
	},
	Band: {
		name: () => t("headers.band"),

		look: { ...PLAIN, colour: "background1", bold: true },
		parts: [{ at: "left", pieces: [TITLE] }],
		line: { width: 4, colour: "accent1", isAround: true },
		fill: "accent1",
	},
	Dateline: {
		name: () => t("headers.dateline"),

		look: { ...PLAIN, colour: "text2" },
		parts: [
			{ at: "left", pieces: [{ kind: "prompt", prompt: "date" }] },
			{ at: "right", pieces: [TITLE] },
		],
		line: { width: 1, colour: "accent1" },
	},
	Byline: {
		name: () => t("headers.byline"),

		look: { ...PLAIN, size: 9 },
		parts: [
			{ at: "left", pieces: [{ kind: "prompt", prompt: "author" }] },
			{
				at: "right",
				pieces: [
					{ kind: "text", text: () => t("headers.page-before") },
					PAGE,
					{ kind: "text", text: () => t("headers.page-between") },
					{ kind: "field", code: "NUMPAGES" },
				],
			},
		],
	},
	"Centre Title": {
		name: () => t("headers.centre-title"),

		look: { size: 10, colour: "accent1", capitals: true, spread: 1 },
		parts: [{ at: "center", pieces: [TITLE] }],
		line: { width: 0.5, colour: "accent1" },
	},
	"Corner Number": {
		name: () => t("headers.corner-number"),

		look: PLAIN,
		parts: [
			{
				at: "right",
				pieces: [
					TITLE,
					{ kind: "text", text: () => " | " },
					{ ...PAGE, look: { size: 14, bold: true, colour: "accent1" } },
				],
			},
		],
	},
} as const satisfies Readonly<Record<string, HeaderDesign>>;

export type HeaderDesignName = keyof typeof HEADER_DESIGNS;

/** What a piece of a design reads on a page `page` of `pages`, a prompt as nothing fills it. */
export function designText(piece: DesignPiece, page: number, pages: number): string {
	if (piece.kind === "text") return piece.text();
	if (piece.kind === "prompt") return PROMPTS[piece.prompt].text();
	return String(piece.code === "PAGE" ? page : pages);
}

function setting(name: string, value?: string | number): XmlElement {
	return element(name, { "w:val": value });
}

/** The shading in a theme colour of text or a paragraph. */
function shading(colour: DesignColour): XmlElement {
	const plain = { "w:val": "clear", "w:color": "auto", "w:fill": "auto" };
	return element("w:shd", { ...plain, "w:themeFill": colour });
}

function runProperties({ size, colour, bold, capitals, spread, shade }: DesignLook): XmlElement {
	return element("w:rPr", {}, [
		...(bold ? [setting("w:b"), setting("w:bCs")] : []),
		...(capitals ? [setting("w:caps")] : []),
		element("w:color", { "w:val": "auto", "w:themeColor": colour }),
		...(spread === undefined ? [] : [setting("w:spacing", twipsOf(spread))]),
		setting("w:sz", size * 2),
		setting("w:szCs", size * 2),
		...(shade === undefined ? [] : [shading(shade)]),
	]);
}

function isPrompt(name: string): name is Prompt {
	return Object.hasOwn(PROMPTS, name);
}

/** What a content control is there to be filled in with, or undefined for one that is no prompt. Other programs tell it by the property it shows. */
export function promptOf(control: XmlElement): Prompt | undefined {
	const properties = control.name === "w:sdt" ? findChild(control, "w:sdtPr") : undefined;
	const tag = findChild(properties, "w:tag")?.attributes["w:val"] ?? "";
	if (isPrompt(tag)) return tag;
	const path = findChild(properties, "w:dataBinding")?.attributes["w:xpath"] ?? "";
	if (/:title\b/.test(path)) return "title";
	if (/:creator\b/.test(path)) return "author";
	if (/:subject\b/.test(path)) return "subtitle";
	return findChild(properties, "w:date") === undefined ? undefined : "date";
}

/** What a prompt reads until something is typed over it. */
export function promptText(prompt: Prompt): string {
	return PROMPTS[prompt].text();
}

/** The content control of a prompt, which holds `typed` or else shows the document's property where that is set. */
export function promptControl(
	prompt: Prompt,
	pack: OfficePackage,
	look: XmlElement,
	typed = "",
): XmlElement {
	const { text, property }: PromptKind = PROMPTS[prompt];
	const stored = property === undefined ? "" : coreProperty(pack, property.name);
	const value = typed || stored;
	const binding = {
		"w:prefixMappings":
			"xmlns:ns0='http://purl.org/dc/elements/1.1/' xmlns:ns1='http://schemas.openxmlformats.org/package/2006/metadata/core-properties'",
		"w:xpath": property?.path,
		"w:storeItemID": "{6C3C8BC8-F283-45AE-878A-BAB7291924A1}",
	};
	const date = element("w:date", {}, [
		setting("w:dateFormat", "dd/MM/yyyy"),
		setting("w:lid", "en-GB"),
		setting("w:storeMappedDataAs", "dateTime"),
		setting("w:calendar", "gregorian"),
	]);
	const properties = element("w:sdtPr", {}, [
		look,
		setting("w:alias", text().replace(/[[\]]/g, "")),
		setting("w:tag", prompt),
		...(prompt === "text" ? [element("w:temporary")] : []),
		...(value === "" ? [element("w:showingPlcHdr")] : []),
		...(property === undefined || value !== stored ? [] : [element("w:dataBinding", binding)]),
		prompt === "date" ? date : element("w:text"),
	]);
	const content = element("w:sdtContent", {}, textRuns(value || text(), look));
	return element("w:sdt", {}, [properties, content]);
}

/** The runs of a piece of a design that is no prompt, its fields reading as on the first page of `pages`. */
export function pieceRuns(
	piece: Exclude<DesignPiece, { kind: "prompt" }>,
	pages: number,
	look: XmlElement | undefined,
): XmlElement[] {
	const text = designText(piece, 1, pages);
	return piece.kind === "text" ? textRuns(text, look) : fieldRuns(piece.code, text, look);
}

/** What stands in the paragraph of a design, the page count of its fields being `pages`. While changes are tracked, it is inserted. */
export function designContent(
	{ parts, look }: HeaderDesign,
	pack: OfficePackage,
	pages: number,
): readonly XmlElement[] {
	const made = parts.flatMap(({ at, pieces }) => {
		const tab = element("w:ptab", {
			"w:relativeTo": "margin",
			"w:alignment": at,
			"w:leader": "none",
		});
		const content = pieces.flatMap((piece) => {
			const own = runProperties({ ...look, ...piece.look });
			if (piece.kind === "prompt") return [promptControl(piece.prompt, pack, own)];
			return pieceRuns(piece, pages, own);
		});
		return at === "left" ? content : [element("w:r", {}, [runProperties(look), tab]), ...content];
	});
	return asInserted(made);
}

/** The properties of the paragraph of a design in a style: its line, which is above a footer's text, and its shading. */
export function designProperties(
	{ line, fill }: HeaderDesign,
	side: HeaderSide,
	style: string,
): XmlElement {
	const own = [setting("w:pStyle", style)];
	if (line !== undefined) {
		const inner = side === "header" ? "bottom" : "top";
		const sides = line.isAround ? ["top", "left", "bottom", "right"] : [inner];
		const attributes = {
			"w:val": "single",
			"w:sz": line.width * 8,
			"w:space": line.isAround ? 0 : 1,
			"w:color": "auto",
			"w:themeColor": line.colour,
		};
		const lines = sides.map((each) => element(`w:${each}`, attributes));
		own.push(element("w:pBdr", {}, lines));
	}
	if (fill !== undefined) own.push(shading(fill));
	return element("w:pPr", {}, own);
}

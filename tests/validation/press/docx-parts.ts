import { escapeXml, HEAD, type Package, tag } from "../../harness/office/package.ts";
import type { CommentSpec, DocSpec } from "./docx-spec.ts";
import { DATE, ordered, ROOT, W, w } from "./docx-xml.ts";

// The parts beside the body of the documents the tests make: settings, notes, comments, document
// properties and custom XML.

const SETTINGS_ORDER =
	"writeProtection view zoom removePersonalInformation removeDateAndTime doNotDisplayPageBoundaries displayBackgroundShape mirrorMargins bordersDoNotSurroundHeader bordersDoNotSurroundFooter gutterAtTop hideSpellingErrors hideGrammaticalErrors proofState attachedTemplate linkStyles stylePaneFormatFilter stylePaneSortMethod documentType mailMerge revisionView trackRevisions doNotTrackMoves doNotTrackFormatting documentProtection autoFormatOverride styleLockTheme styleLockQFSet defaultTabStop autoHyphenation consecutiveHyphenLimit hyphenationZone doNotHyphenateCaps evenAndOddHeaders bookFoldPrinting bookFoldPrintingSheets drawingGridHorizontalSpacing drawingGridVerticalSpacing characterSpacingControl footnotePr endnotePr compat docVars rsids themeFontLang clrSchemeMapping decimalSymbol listSeparator".split(
		" ",
	);
const COMPAT = [
	["compatibilityMode", 15],
	["overrideTableStyleFontSizeAndJustification", 1],
	["enableOpenTypeFeatures", 1],
	["doNotFlipMirrorIndents", 1],
	["differentiateMultirowTableHeaders", 1],
	["useWord2013TrackBottomHyphenation", 0],
] as const;

/** word/settings.xml: default tab stops every 36 pt, today's layout rules, and `extra`, whole elements. */
export function settingsXml(
	extra: readonly string[],
	even: boolean,
	notes: readonly string[],
): string {
	const separators = '<w:footnote w:id="-1"/><w:footnote w:id="0"/>';
	const [footnotes, endnotes] = notes;
	const elements = [
		w("defaultTabStop", { val: 720 }),
		w("characterSpacingControl", { val: "doNotCompress" }),
		even ? "<w:evenAndOddHeaders/>" : "",
		footnotes ? w("footnotePr", {}, separators) : "",
		endnotes ? w("endnotePr", {}, separators.replaceAll("footnote", "endnote")) : "",
		w(
			"compat",
			{},
			...COMPAT.map(([name, val]) =>
				w("compatSetting", { name, uri: "http://schemas.microsoft.com/office/word", val }),
			),
		),
		w("themeFontLang", { val: "en-GB" }),
		'<w:clrSchemeMapping w:bg1="light1" w:t1="dark1" w:bg2="light2" w:t2="dark2" w:accent1="accent1" w:accent2="accent2" w:accent3="accent3" w:accent4="accent4" w:accent5="accent5" w:accent6="accent6" w:hyperlink="hyperlink" w:followedHyperlink="followedHyperlink"/>',
		'<w:decimalSymbol w:val="."/><w:listSeparator w:val=","/>',
		...extra,
	];
	return HEAD + tag("w:settings", { "xmlns:w": W.w }, ordered(elements, SETTINGS_ORDER));
}

/** word/footnotes.xml or word/endnotes.xml: the two separators, then a note for each text, w:id 1 on. */
export function notesXml(kind: "footnotes" | "endnotes", texts: readonly string[]): string {
	const [name, style] = kind === "footnotes" ? ["footnote", "Footnote"] : ["endnote", "Endnote"];
	const separator = (type: string, id: number, mark: string) =>
		w(name, { type, id }, w("p", {}, w("r", {}, `<w:${mark}/>`)));
	const notes = texts.map((text, index) => {
		const mark = w(
			"r",
			{},
			w("rPr", {}, w("rStyle", { val: `${style}Reference` })),
			w(`${name}Ref`),
		);
		const words = w("r", {}, w("t", { "xml:space": "preserve" }, escapeXml(` ${text}`)));
		const properties = w("pPr", {}, w("pStyle", { val: `${style}Text` }));
		return w(name, { id: index + 1 }, w("p", {}, properties, mark, words));
	});
	return (
		HEAD +
		tag(
			`w:${kind}`,
			ROOT,
			separator("separator", -1, "separator"),
			separator("continuationSeparator", 0, "continuationSeparator"),
			...notes,
		)
	);
}

interface Part {
	readonly path: string;
	readonly type: string;
	readonly relation: string;
	readonly content: string;
}

const paraId = (id: number) => (0x10000000 + id).toString(16).toUpperCase();

function commentXml(comment: { author: string; text: string }, id: number): string {
	const initials = comment.author
		.split(" ")
		.map((word) => word.slice(0, 1))
		.join("");
	const mark = w(
		"r",
		{},
		w("rPr", {}, w("rStyle", { val: "CommentReference" })),
		"<w:annotationRef/>",
	);
	const words = w("r", {}, w("t", { "xml:space": "preserve" }, escapeXml(comment.text)));
	const paragraph = w(
		"p",
		{ "w14:paraId": paraId(id) },
		w("pPr", {}, w("pStyle", { val: "CommentText" })),
		mark,
		words,
	);
	return w("comment", { id, author: comment.author, date: DATE, initials }, paragraph);
}

/** The w:ids of a comment and its replies: they are counted through in the order of `comments`. */
export function commentIds(comments: readonly CommentSpec[], number: number): number[] {
	const before = comments
		.slice(0, number - 1)
		.reduce((sum, comment) => sum + 1 + (comment.replies?.length ?? 0), 0);
	const replies = comments[number - 1]?.replies?.length ?? 0;
	return Array.from({ length: replies + 1 }, (_, index) => before + index);
}

/** word/comments.xml and word/commentsExtended.xml, which holds the threads and what is resolved. */
export function commentParts(comments: readonly CommentSpec[]): Part[] {
	if (comments.length === 0) return [];
	const threads = comments.map((comment, index) => ({
		ids: commentIds(comments, index + 1),
		said: [comment, ...(comment.replies ?? [])],
		done: comment.resolved ? 1 : 0,
	}));
	const written = threads.flatMap(({ ids, said }) =>
		said.map((each, index) => commentXml(each, ids[index] ?? 0)),
	);
	const extended = threads.flatMap(({ ids, done }) =>
		ids.map((id, index) =>
			tag("w15:commentEx", {
				"w15:paraId": paraId(id),
				"w15:paraIdParent": index === 0 ? undefined : paraId(ids[0] ?? 0),
				"w15:done": done,
			}),
		),
	);
	return [
		{
			path: "word/comments.xml",
			type: "comments+xml",
			relation: "comments",
			content: HEAD + tag("w:comments", ROOT, ...written),
		},
		{
			path: "word/commentsExtended.xml",
			type: "application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml",
			relation: "http://schemas.microsoft.com/office/2011/relationships/commentsExtended",
			content: HEAD + tag("w15:commentsEx", ROOT, ...extended),
		},
	];
}

/** customXml/item1.xml with its properties part, when the document has one. */
export function customParts(pack: Package, main: string, content: string | undefined): void {
	if (content === undefined) return;
	pack.add("customXml/item1.xml", undefined, content);
	const properties = tag(
		"ds:datastoreItem",
		{
			"ds:itemID": "{5A3E1C2B-7D4F-4E6A-9B8C-00000000270F}",
			"xmlns:ds": "http://schemas.openxmlformats.org/officeDocument/2006/customXml",
		},
		"<ds:schemaRefs/>",
	);
	pack.add(
		"customXml/itemProps1.xml",
		"application/vnd.openxmlformats-officedocument.customXmlProperties+xml",
		HEAD + properties,
	);
	pack.relate("customXml/item1.xml", "customXmlProps", "customXml/itemProps1.xml");
	pack.relate(main, "customXml", "customXml/item1.xml");
}

/** docProps/core.xml and docProps/app.xml. */
export function propertyParts(pack: Package, { author, title }: DocSpec): void {
	const text = (name: string, value: string | undefined) =>
		value === undefined ? "" : tag(name, {}, escapeXml(value));
	const date = (name: string) => tag(name, { "xsi:type": "dcterms:W3CDTF" }, DATE);
	const core = tag(
		"cp:coreProperties",
		{
			"xmlns:cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
			"xmlns:dc": "http://purl.org/dc/elements/1.1/",
			"xmlns:dcterms": "http://purl.org/dc/terms/",
			"xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance",
		},
		text("dc:title", title),
		text("dc:creator", author),
		text("cp:lastModifiedBy", author),
		date("dcterms:created"),
		date("dcterms:modified"),
	);
	const type = "application/vnd.openxmlformats-package.core-properties+xml";
	pack.add("docProps/core.xml", type, HEAD + core);
	pack.add(
		"docProps/app.xml",
		"application/vnd.openxmlformats-officedocument.extended-properties+xml",
		HEAD +
			tag(
				"Properties",
				{ xmlns: "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" },
				tag("Application", {}, "Openware validation"),
			),
	);
	pack.relate(
		"",
		"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
		"docProps/core.xml",
	);
	pack.relate("", "extended-properties", "docProps/app.xml");
}

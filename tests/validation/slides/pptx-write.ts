import { type ChartSpec, chartXml, workbook } from "../../harness/office/chart.ts";
import { emu, escapeXml, HEAD, Package, tag } from "../../harness/office/package.ts";
import { OPENWARE, type Theme, themeXml } from "../../harness/office/theme.ts";
import {
	handoutMasterXml,
	LAYOUTS,
	type LayoutName,
	layout,
	layoutXml,
	masterXml,
	NS,
	notesMasterXml,
	notesXml,
	PML,
	PRESENTATION_PROPERTIES,
	paragraph,
	ph,
	placeholderName,
	plainLevels,
	sp,
	TABLE_STYLES,
	TREE_START,
	txBody,
	VIEW_PROPERTIES,
	xfrm,
} from "./ooxml.ts";

// Presentations written from a small description, as the fixtures and the seeded decks are made:
// the theme, one slide master with the eleven layouts, and slides holding placeholder text, shapes,
// notes and comments. Everything is in the elements the familiar desktop editor writes.

/** A shape on a slide, after its placeholders. Lengths in points. */
export interface ShapeSpec {
	readonly name: string;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Its a:prstGeom preset, rect unless given. */
	readonly geometry?: string;
	/** Its own fill: a theme colour as a:schemeClr names it, such as accent1, #RRGGBB, or none; left out, its shape style's, Accent 1. */
	readonly fill?: string;
	/** One paragraph of text, drawn in Background 1 by its shape style. */
	readonly text?: string;
	/** Hidden, as the Selection pane hides it (p:cNvPr hidden). */
	readonly hidden?: boolean;
	/** A clustered column chart of one series instead of a shape, its data in an embedded workbook. */
	readonly chart?: ChartSpec;
}

export interface SlideSpec {
	readonly layout: LayoutName;
	/**
	 * The paragraphs of the layout's placeholders in its order, title first. A placeholder past the
	 * end of the list or given null is left off the slide; an empty list makes an empty placeholder.
	 */
	readonly text?: readonly (readonly string[] | null)[];
	readonly shapes?: readonly ShapeSpec[];
	/** Speaker notes, paragraphs split at "\n". */
	readonly notes?: string;
	readonly hidden?: boolean;
	/** A p:transition element, written after the slide's colour map. */
	readonly transition?: string;
}

export interface CommentSpec {
	/** The slide's position, from 1. */
	readonly slide: number;
	readonly author: string;
	readonly text: string;
}

export interface DeckSpec {
	/** The theme, Openware unless given. */
	readonly theme?: Theme;
	readonly slides: readonly SlideSpec[];
	/** What the main part is: a presentation (.pptx, the default), a template (.potx) or a show (.ppsx). */
	readonly kind?: "pptx" | "potx" | "ppsx";
	/** The author, dc:creator in the core properties. */
	readonly author?: string;
	/** Modern comments (p188:cm), each a thread of one comment. */
	readonly comments?: readonly CommentSpec[];
	/** The content of customXml/item1.xml, a custom XML part. */
	readonly customXml?: string;
}

const MAIN = {
	pptx: "presentation.main+xml",
	potx: "template.main+xml",
	ppsx: "slideshow.main+xml",
};
const MS = "http://schemas.microsoft.com/office/2018/10/relationships";
const CREATED = "2026-01-01T00:00:00Z";

/** A GUID made from a number, so the same deck makes the same bytes. */
function guid(n: number): string {
	const hex = n.toString(16).toUpperCase().padStart(12, "0");
	return `{5A3E1C2B-7D4F-4E6A-9B8C-${hex}}`;
}

/** The slide's placeholders as shapes with ids from 2, then its own shapes; also each chart's place among them. */
function slideShapes(slide: SlideSpec, chartIds: readonly string[]): string[] {
	const specs = layout(slide.layout).placeholders;
	const shapes: string[] = [];
	let id = 2;
	slide.text?.forEach((paragraphs, position) => {
		const spec = specs[position];
		if (spec === undefined) throw new Error(`${slide.layout} has no placeholder ${position}`);
		if (paragraphs === null) return;
		const content =
			paragraphs.length === 0 ? [paragraph("")] : paragraphs.map((text) => paragraph(text));
		shapes.push(
			sp(
				{ id, name: `${placeholderName(spec)} ${id - 1}` },
				ph(spec),
				"",
				txBody({}, "", ...content),
			),
		);
		id += 1;
	});
	let charts = 0;
	for (const shape of slide.shapes ?? []) {
		shapes.push(
			shape.chart ? chartFrame(id, shape, chartIds[charts++] ?? "") : shapeXml(id, shape),
		);
		id += 1;
	}
	return shapes;
}

const STYLE =
	'<p:style><a:lnRef idx="2"><a:schemeClr val="accent1"><a:shade val="15000"/></a:schemeClr></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></p:style>';

function fillXml(fill: string | undefined): string {
	if (fill === undefined) return "";
	if (fill === "none") return "<a:noFill/>";
	const colour = fill.startsWith("#")
		? tag("a:srgbClr", { val: fill.slice(1).toUpperCase() })
		: tag("a:schemeClr", { val: fill });
	return tag("a:solidFill", {}, colour);
}

function frame(shape: ShapeSpec): [number, number, number, number] {
	return [emu(shape.left), emu(shape.top), emu(shape.width), emu(shape.height)];
}

/** A shape in the default shape style: its fill, if any, its own; no outline, effects or text margins of its own. */
function shapeXml(id: number, shape: ShapeSpec): string {
	const geometry = tag("a:prstGeom", { prst: shape.geometry ?? "rect" }, "<a:avLst/>");
	const centred = tag("a:pPr", { algn: "ctr" });
	const body = txBody({ rtlCol: "0", anchor: "ctr" }, "", paragraph(shape.text ?? "", centred));
	return sp(
		{ id, name: shape.name, hidden: shape.hidden },
		"",
		xfrm(frame(shape)) + geometry + fillXml(shape.fill),
		STYLE,
		body,
	);
}

function chartFrame(id: number, shape: ShapeSpec, relationship: string): string {
	return tag(
		"p:graphicFrame",
		{},
		tag(
			"p:nvGraphicFramePr",
			{},
			tag("p:cNvPr", { id, name: shape.name }),
			"<p:cNvGraphicFramePr/><p:nvPr/>",
		),
		xfrm(frame(shape), "p:xfrm"),
		tag(
			"a:graphic",
			{},
			tag(
				"a:graphicData",
				{ uri: NS.c },
				tag("c:chart", { "xmlns:c": NS.c, "r:id": relationship }),
			),
		),
	);
}

function slideXml(
	slide: SlideSpec,
	number: number,
	extra: { charts: string[]; comments?: string },
): string {
	const creation = tag(
		"p:extLst",
		{},
		tag(
			"p:ext",
			{ uri: "{BB962C8B-B14F-4D97-AF65-F5344CB8AC3E}" },
			tag("p14:creationId", { "xmlns:p14": NS.p14, val: 1000 + number }),
		),
	);
	const comments =
		extra.comments === undefined
			? ""
			: tag(
					"p:extLst",
					{},
					tag(
						"p:ext",
						{ uri: "{6950BFC3-D8DA-4A85-94F7-54DA5524770B}" },
						tag("p188:commentRel", { "xmlns:p188": NS.p188, "r:id": extra.comments }),
					),
				);
	return (
		HEAD +
		tag(
			"p:sld",
			{ ...PML, show: slide.hidden ? 0 : undefined },
			tag(
				"p:cSld",
				{},
				tag("p:spTree", {}, TREE_START, ...slideShapes(slide, extra.charts)),
				creation,
			),
			"<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>",
			slide.transition ?? "",
			comments,
		)
	);
}

// The package

/** The slide master with its layouts, the notes and handout masters, and a theme for each. */
function addMasters(pack: Package, theme: Theme): void {
	const layouts = LAYOUTS.map((each, index) => {
		const path = `ppt/slideLayouts/slideLayout${index + 1}.xml`;
		pack.add(path, "slideLayout+xml", layoutXml(each.name));
		pack.relate(path, "slideMaster", "ppt/slideMasters/slideMaster1.xml");
		return pack.relate("ppt/slideMasters/slideMaster1.xml", "slideLayout", path);
	});
	pack.relate("ppt/slideMasters/slideMaster1.xml", "theme", "ppt/theme/theme1.xml");
	pack.add("ppt/slideMasters/slideMaster1.xml", "slideMaster+xml", masterXml(layouts));
	pack.add("ppt/notesMasters/notesMaster1.xml", "notesMaster+xml", notesMasterXml());
	pack.add("ppt/handoutMasters/handoutMaster1.xml", "handoutMaster+xml", handoutMasterXml());
	[1, 2, 3].forEach((n) => {
		pack.add(
			`ppt/theme/theme${n}.xml`,
			"application/vnd.openxmlformats-officedocument.theme+xml",
			themeXml(theme),
		);
	});
	pack.relate("ppt/notesMasters/notesMaster1.xml", "theme", "ppt/theme/theme2.xml");
	pack.relate("ppt/handoutMasters/handoutMaster1.xml", "theme", "ppt/theme/theme3.xml");
}

/** The slide at `index`'s part, its notes, charts and comments, with their relationships; returns the slide's path. */
function addSlide(
	pack: Package,
	deck: DeckSpec,
	index: number,
	authors: readonly string[],
): string {
	const slide = deck.slides[index] as SlideSpec;
	const path = `ppt/slides/slide${index + 1}.xml`;
	const layoutNumber = LAYOUTS.findIndex((each) => each.name === slide.layout) + 1;
	pack.relate(path, "slideLayout", `ppt/slideLayouts/slideLayout${layoutNumber}.xml`);
	const charts = (slide.shapes ?? [])
		.filter((shape) => shape.chart !== undefined)
		.map((shape, n) => {
			const chart = `ppt/charts/chart${index + 1}${n + 1}.xml`;
			const book = `ppt/embeddings/Microsoft_Excel_Worksheet${index + 1}${n + 1}.xlsx`;
			pack.add(book, undefined, workbook(shape.chart as ChartSpec));
			pack.add(
				chart,
				"application/vnd.openxmlformats-officedocument.drawingml.chart+xml",
				chartXml(shape.chart as ChartSpec, pack.relate(chart, "package", book)),
			);
			return pack.relate(path, "chart", chart);
		});
	if (slide.notes !== undefined) {
		const notes = `ppt/notesSlides/notesSlide${index + 1}.xml`;
		pack.add(notes, "notesSlide+xml", notesXml(slide.notes));
		pack.relate(notes, "notesMaster", "ppt/notesMasters/notesMaster1.xml");
		pack.relate(notes, "slide", path);
		pack.relate(path, "notesSlide", notes);
	}
	const comments = (deck.comments ?? []).filter((comment) => comment.slide === index + 1);
	const relation =
		comments.length === 0 ? undefined : addComments(pack, { path, index, comments, authors });
	pack.add(
		path,
		"slide+xml",
		slideXml(slide, index + 1, { charts, ...(relation ? { comments: relation } : {}) }),
	);
	return path;
}

function addComments(
	pack: Package,
	at: { path: string; index: number; comments: readonly CommentSpec[]; authors: readonly string[] },
): string {
	const part = `ppt/comments/modernComment_${(256 + at.index).toString(16).toUpperCase()}_${(1000 + at.index + 1).toString(16).toUpperCase()}.xml`;
	const threads = at.comments.map((comment, n) =>
		tag(
			"p188:cm",
			{
				id: guid(100 + n),
				authorId: guid(at.authors.indexOf(comment.author) + 1),
				created: "2026-01-01T09:00:00.000",
			},
			tag(
				"pc:sldMkLst",
				{ "xmlns:pc": NS.pc },
				"<pc:docMk/>",
				tag("pc:sldMk", { cId: 1000 + at.index + 1, sldId: 256 + at.index }),
			),
			tag("p188:txBody", {}, "<a:bodyPr/><a:lstStyle/>", paragraph(comment.text)),
		),
	);
	pack.add(
		part,
		"application/vnd.ms-powerpoint.comments+xml",
		HEAD +
			tag("p188:cmLst", { "xmlns:a": NS.a, "xmlns:r": NS.r, "xmlns:p188": NS.p188 }, ...threads),
	);
	return pack.relate(at.path, `${MS}/comments`, part);
}

function presentationXml(slides: readonly string[], masters: readonly string[]): string {
	const [master = "", notes = "", handout = ""] = masters;
	return (
		HEAD +
		tag(
			"p:presentation",
			{ ...PML, saveSubsetFonts: 1 },
			tag("p:sldMasterIdLst", {}, tag("p:sldMasterId", { id: 2147483648, "r:id": master })),
			tag("p:notesMasterIdLst", {}, tag("p:notesMasterId", { "r:id": notes })),
			tag("p:handoutMasterIdLst", {}, tag("p:handoutMasterId", { "r:id": handout })),
			slides.length === 0
				? ""
				: tag(
						"p:sldIdLst",
						{},
						...slides.map((id, index) => tag("p:sldId", { id: 256 + index, "r:id": id })),
					),
			tag("p:sldSz", { cx: 12192000, cy: 6858000 }),
			tag("p:notesSz", { cx: 6858000, cy: 9144000 }),
			tag(
				"p:defaultTextStyle",
				{},
				'<a:defPPr><a:defRPr lang="en-US"/></a:defPPr>',
				plainLevels(1800),
			),
		)
	);
}

function properties(deck: DeckSpec): string {
	const author = escapeXml(deck.author ?? "");
	return (
		HEAD +
		tag(
			"cp:coreProperties",
			{
				"xmlns:cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
				"xmlns:dc": "http://purl.org/dc/elements/1.1/",
				"xmlns:dcterms": "http://purl.org/dc/terms/",
				"xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance",
			},
			author ? tag("dc:creator", {}, author) : "",
			author ? tag("cp:lastModifiedBy", {}, author) : "",
			tag("dcterms:created", { "xsi:type": "dcterms:W3CDTF" }, CREATED),
			tag("dcterms:modified", { "xsi:type": "dcterms:W3CDTF" }, CREATED),
		)
	);
}

function addAuthors(pack: Package, authors: readonly string[]): void {
	if (authors.length === 0) return;
	const list = authors.map((name, n) =>
		tag("p188:author", {
			id: guid(n + 1),
			name,
			initials: name.slice(0, 1),
			userId: name,
			providerId: "None",
		}),
	);
	pack.add(
		"ppt/authors.xml",
		"application/vnd.ms-powerpoint.authors+xml",
		HEAD +
			tag("p188:authorLst", { "xmlns:a": NS.a, "xmlns:r": NS.r, "xmlns:p188": NS.p188 }, ...list),
	);
	pack.relate("ppt/presentation.xml", `${MS}/authors`, "ppt/authors.xml");
}

function addCustomXml(pack: Package, content: string | undefined): void {
	if (content === undefined) return;
	pack.add("customXml/item1.xml", undefined, content);
	pack.add(
		"customXml/itemProps1.xml",
		"application/vnd.openxmlformats-officedocument.customXmlProperties+xml",
		HEAD +
			tag(
				"ds:datastoreItem",
				{
					"ds:itemID": guid(9999),
					"xmlns:ds": "http://schemas.openxmlformats.org/officeDocument/2006/customXml",
				},
				"<ds:schemaRefs/>",
			),
	);
	pack.relate("customXml/item1.xml", "customXmlProps", "customXml/itemProps1.xml");
	pack.relate("ppt/presentation.xml", "customXml", "customXml/item1.xml");
}

function appProperties(deck: DeckSpec): string {
	const count = (test: (slide: SlideSpec) => boolean) => String(deck.slides.filter(test).length);
	return (
		HEAD +
		tag(
			"Properties",
			{ xmlns: "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" },
			tag("Application", {}, "Openware validation"),
			tag(
				"Slides",
				{},
				count(() => true),
			),
			tag(
				"Notes",
				{},
				count((slide) => slide.notes !== undefined),
			),
			tag(
				"HiddenSlides",
				{},
				count((slide) => slide.hidden === true),
			),
		)
	);
}

/** A presentation written from `deck`. */
export function writePptx(deck: DeckSpec): Uint8Array {
	const pack = new Package("presentationml");
	const main = "ppt/presentation.xml";
	pack.byDefault("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
	addMasters(pack, deck.theme ?? OPENWARE);
	const authors = [...new Set((deck.comments ?? []).map((comment) => comment.author))];
	const master = pack.relate(main, "slideMaster", "ppt/slideMasters/slideMaster1.xml");
	const slides = deck.slides.map((_, index) =>
		pack.relate(main, "slide", addSlide(pack, deck, index, authors)),
	);
	const notes = pack.relate(main, "notesMaster", "ppt/notesMasters/notesMaster1.xml");
	const handout = pack.relate(main, "handoutMaster", "ppt/handoutMasters/handoutMaster1.xml");
	for (const [part, type, content] of [
		["ppt/presProps.xml", "presProps", PRESENTATION_PROPERTIES],
		["ppt/viewProps.xml", "viewProps", VIEW_PROPERTIES],
		["ppt/tableStyles.xml", "tableStyles", TABLE_STYLES],
	] as const) {
		pack.add(part, `${type}+xml`, content);
		pack.relate(main, type, part);
	}
	pack.relate(main, "theme", "ppt/theme/theme1.xml");
	addAuthors(pack, authors);
	addCustomXml(pack, deck.customXml);
	pack.add(main, MAIN[deck.kind ?? "pptx"], presentationXml(slides, [master, notes, handout]));
	pack.add(
		"docProps/core.xml",
		"application/vnd.openxmlformats-package.core-properties+xml",
		properties(deck),
	);
	pack.add(
		"docProps/app.xml",
		"application/vnd.openxmlformats-officedocument.extended-properties+xml",
		appProperties(deck),
	);
	pack.relate("", "officeDocument", main);
	pack.relate(
		"",
		"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
		"docProps/core.xml",
	);
	pack.relate("", "extended-properties", "docProps/app.xml");
	return pack.bytes();
}

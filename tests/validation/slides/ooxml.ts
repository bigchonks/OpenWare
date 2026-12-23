import { EMU_PER_POINT, escapeXml, HEAD, NS as OFFICE, tag } from "../../harness/office/package.ts";

// The parts every presentation the tests make shares: its slide master with the eleven layouts of
// the spec's interface, and its notes and handout masters.
// Geometry is the familiar desktop editor's default 16:9 template's, in EMU (12,700 per point).

export const NS = {
	...OFFICE,
	p: "http://schemas.openxmlformats.org/presentationml/2006/main",
	p14: "http://schemas.microsoft.com/office/powerpoint/2010/main",
	p188: "http://schemas.microsoft.com/office/powerpoint/2018/8/main",
	pc: "http://schemas.microsoft.com/office/powerpoint/2013/main/command",
} as const;

/** The namespaces of a PresentationML part's root element. */
export const PML = { "xmlns:a": NS.a, "xmlns:r": NS.r, "xmlns:p": NS.p };

// Layouts

export type LayoutName =
	| "Title Slide"
	| "Title and Content"
	| "Section Header"
	| "Two Content"
	| "Comparison"
	| "Title Only"
	| "Blank"
	| "Content with Caption"
	| "Picture with Caption"
	| "Title and Vertical Text"
	| "Vertical Title and Text";

/** A frame in EMU: left, top, width and height. */
type Frame = readonly [number, number, number, number];

/** A layout's placeholder: its p:ph type (obj for a content placeholder), idx, sz and orientation, frame and text style. */
export interface PlaceholderSpec {
	readonly type: string;
	readonly index: number;
	readonly size?: "half" | "quarter" | undefined;
	readonly vertical?: boolean;
	/** Its own frame; left out, the master's placeholder of its kind gives it. */
	readonly frame?: Frame;
	/** Attributes of its a:bodyPr. */
	readonly body?: Readonly<Record<string, string>>;
	/** Its a:lvl1pPr's attributes and content, as the layout styles its first level. */
	readonly level1?: string;
}

const MASTER_TITLE: Frame = [838200, 365125, 10515600, 1325563];
const MASTER_BODY: Frame = [838200, 1825625, 10515600, 4351338];
const CENTRED = '<a:lvl1pPr algn="ctr"><a:defRPr sz="6000"/></a:lvl1pPr>';
const NO_BULLET = (size: number, more = "") =>
	`<a:lvl1pPr marL="0" indent="0"${more}><a:buNone/><a:defRPr sz="${size}"/></a:lvl1pPr>`;
const BOTTOM = { anchor: "b" };
const VERTICAL = { vert: "eaVert" };
const CAPTION_TITLE: PlaceholderSpec = {
	type: "title",
	index: 0,
	frame: [839788, 457200, 3932237, 1600200],
	body: BOTTOM,
	level1: '<a:lvl1pPr><a:defRPr sz="3200"/></a:lvl1pPr>',
};
const CAPTION_TEXT: PlaceholderSpec = {
	type: "body",
	index: 2,
	size: "half",
	frame: [839788, 2057400, 3932237, 3811588],
	level1: NO_BULLET(1600),
};
const TITLE: PlaceholderSpec = { type: "title", index: 0 };
const HEADING = (index: number, left: number): PlaceholderSpec => ({
	type: "body",
	index,
	size: index === 1 ? undefined : "quarter",
	frame: [left, 1681163, left === 839788 ? 5157787 : 5183188, 823912],
	body: BOTTOM,
	level1: `<a:lvl1pPr marL="0" indent="0"><a:buNone/><a:defRPr sz="2400" b="1"/></a:lvl1pPr>`,
});

/** The eleven layouts in order: their names, their p:sldLayout types and their placeholders but the date, footer and slide number ones. */
export const LAYOUTS: readonly {
	readonly name: LayoutName;
	readonly type: string;
	readonly placeholders: readonly PlaceholderSpec[];
}[] = [
	{
		name: "Title Slide",
		type: "title",
		placeholders: [
			{
				type: "ctrTitle",
				index: 0,
				frame: [1524000, 1122363, 9144000, 2387600],
				body: BOTTOM,
				level1: CENTRED,
			},
			{
				type: "subTitle",
				index: 1,
				frame: [1524000, 3602038, 9144000, 1655762],
				level1: NO_BULLET(2400, ' algn="ctr"'),
			},
		],
	},
	{ name: "Title and Content", type: "obj", placeholders: [TITLE, { type: "obj", index: 1 }] },
	{
		name: "Section Header",
		type: "secHead",
		placeholders: [
			{
				type: "title",
				index: 0,
				frame: [831850, 1709738, 10515600, 2852737],
				body: BOTTOM,
				level1: '<a:lvl1pPr><a:defRPr sz="6000"/></a:lvl1pPr>',
			},
			{
				type: "body",
				index: 1,
				frame: [831850, 4589463, 10515600, 1500187],
				level1: NO_BULLET(2400),
			},
		],
	},
	{
		name: "Two Content",
		type: "twoObj",
		placeholders: [
			TITLE,
			{ type: "obj", index: 1, size: "half", frame: [838200, 1825625, 5181600, 4351338] },
			{ type: "obj", index: 2, size: "half", frame: [6172200, 1825625, 5181600, 4351338] },
		],
	},
	{
		name: "Comparison",
		type: "twoTxTwoObj",
		placeholders: [
			{ type: "title", index: 0, frame: [839788, 365125, 10515600, 1325563] },
			HEADING(1, 839788),
			{ type: "obj", index: 2, size: "half", frame: [839788, 2505075, 5157787, 3684588] },
			HEADING(3, 6172200),
			{ type: "obj", index: 4, size: "quarter", frame: [6172200, 2505075, 5183188, 3684588] },
		],
	},
	{ name: "Title Only", type: "titleOnly", placeholders: [TITLE] },
	{ name: "Blank", type: "blank", placeholders: [] },
	{
		name: "Content with Caption",
		type: "objTx",
		placeholders: [
			CAPTION_TITLE,
			{ type: "obj", index: 1, frame: [5183188, 987425, 6172200, 4873625] },
			CAPTION_TEXT,
		],
	},
	{
		name: "Picture with Caption",
		type: "picTx",
		placeholders: [
			CAPTION_TITLE,
			{
				type: "pic",
				index: 1,
				frame: [5183188, 987425, 6172200, 4873625],
				level1: NO_BULLET(3200),
			},
			CAPTION_TEXT,
		],
	},
	{
		name: "Title and Vertical Text",
		type: "vertTx",
		placeholders: [TITLE, { type: "body", index: 1, vertical: true, body: VERTICAL }],
	},
	{
		name: "Vertical Title and Text",
		type: "vertTitleAndTx",
		placeholders: [
			{
				type: "title",
				index: 0,
				vertical: true,
				frame: [8724900, 365125, 2628900, 5811838],
				body: VERTICAL,
			},
			{
				type: "body",
				index: 1,
				vertical: true,
				frame: [838200, 365125, 7734300, 5811838],
				body: VERTICAL,
			},
		],
	},
];

/** The date, footer and slide number placeholders: each layout's (idx 10 to 12) and their frames on the master. */
const FOOTERS: readonly (PlaceholderSpec & { frame: Frame })[] = [
	{ type: "dt", index: 10, size: "half", frame: [838200, 6356350, 2743200, 365125] },
	{ type: "ftr", index: 11, size: "quarter", frame: [4038600, 6356350, 4114800, 365125] },
	{ type: "sldNum", index: 12, size: "quarter", frame: [8610600, 6356350, 2743200, 365125] },
];

export function layout(name: LayoutName): (typeof LAYOUTS)[number] {
	const found = LAYOUTS.find((each) => each.name === name);
	if (found === undefined) throw new Error(`There is no layout named ${name}`);
	return found;
}

/** The frame in points, left, top, width and height, of the placeholder at `position` (from 0) of a layout, as a slide shows it when it has none of its own. */
export function placeholderFrame(
	name: LayoutName,
	position: number,
): [number, number, number, number] {
	const spec = layout(name).placeholders[position];
	if (spec === undefined) throw new Error(`${name} has no placeholder ${position}`);
	const frame = spec.frame ?? (spec.type === "title" ? MASTER_TITLE : MASTER_BODY);
	return frame.map((value) => value / EMU_PER_POINT) as [number, number, number, number];
}

/** What a slide names a placeholder of this kind, before its number: Title, Subtitle, Content Placeholder and so on. */
export function placeholderName(spec: PlaceholderSpec): string {
	if (spec.type === "title" || spec.type === "ctrTitle")
		return spec.vertical ? "Vertical Title" : "Title";
	if (spec.vertical) return "Vertical Text Placeholder";
	const names: Record<string, string> = {
		subTitle: "Subtitle",
		obj: "Content Placeholder",
		pic: "Picture Placeholder",
		dt: "Date Placeholder",
		ftr: "Footer Placeholder",
		sldNum: "Slide Number Placeholder",
		sldImg: "Slide Image Placeholder",
		hdr: "Header Placeholder",
	};
	return names[spec.type] ?? "Text Placeholder";
}

/** A placeholder's p:ph element. */
export function ph(spec: PlaceholderSpec): string {
	return tag("p:ph", {
		type: spec.type === "obj" ? undefined : spec.type,
		orient: spec.vertical ? "vert" : undefined,
		sz: spec.size,
		idx: spec.index === 0 ? undefined : spec.index,
	});
}

export function xfrm(frame: Frame | undefined, element = "a:xfrm"): string {
	if (frame === undefined) return "";
	const [x, y, cx, cy] = frame;
	return tag(element, {}, tag("a:off", { x, y }), tag("a:ext", { cx, cy }));
}

/** A run of text with no formatting of its own, or the end mark of an empty paragraph. */
export function paragraph(text: string, properties = ""): string {
	if (text === "") return tag("a:p", {}, properties, tag("a:endParaRPr", { lang: "en-US" }));
	return tag(
		"a:p",
		{},
		properties,
		tag("a:r", {}, tag("a:rPr", { lang: "en-US" }), tag("a:t", {}, escapeXml(text))),
	);
}

/** What p:cNvPr says of a shape. */
export interface Names {
	readonly id: number;
	readonly name: string;
	readonly hidden?: boolean | undefined;
}

/** A p:sp: its id and name, its p:nvPr content, its p:spPr content, then its p:style and p:txBody. */
export function sp(names: Names, nvPr: string, spPr: string, ...rest: string[]): string {
	const locks = nvPr.includes("<p:ph") ? tag("a:spLocks", { noGrp: 1 }) : "";
	return tag(
		"p:sp",
		{},
		tag(
			"p:nvSpPr",
			{},
			tag("p:cNvPr", { id: names.id, name: names.name, hidden: names.hidden ? 1 : undefined }),
			tag("p:cNvSpPr", {}, ...(locks ? [locks] : [])),
			tag("p:nvPr", {}, nvPr),
		),
		tag("p:spPr", {}, spPr),
		...rest,
	);
}

export function txBody(
	body: Readonly<Record<string, string>>,
	list: string,
	...paragraphs: string[]
): string {
	return tag(
		"p:txBody",
		{},
		tag("a:bodyPr", body),
		list ? tag("a:lstStyle", {}, list) : "<a:lstStyle/>",
		...paragraphs,
	);
}

/** The group properties every shape tree starts with. */
export const TREE_START =
	'<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const MASTER_MAP = "<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>";
const FIELD = (type: string, text: string) =>
	tag(
		"a:p",
		{},
		tag(
			"a:fld",
			{
				id: `{${type === "slidenum" ? "6D3C3B1E-2B1A-4C5E-9F0A-6A2B1C3D4E5F" : "9A1B2C3D-4E5F-4A6B-8C7D-0E1F2A3B4C5D"}}`,
				type,
			},
			tag("a:rPr", { lang: "en-US" }),
			tag("a:t", {}, escapeXml(text)),
		),
	);

function footerShape(spec: PlaceholderSpec, id: number, frame?: Frame): string {
	const text =
		spec.type === "dt"
			? FIELD("datetimeFigureOut", "1/1/2026")
			: spec.type === "sldNum"
				? FIELD("slidenum", "‹#›")
				: paragraph("");
	return sp(
		{ id, name: `${placeholderName(spec)} ${id - 1}` },
		ph(spec),
		xfrm(frame),
		txBody({}, "", text),
	);
}

function layoutShape(spec: PlaceholderSpec, id: number): string {
	const prompt =
		spec.type === "title" || spec.type === "ctrTitle"
			? "Click to edit Master title style"
			: spec.type === "subTitle"
				? "Click to edit Master subtitle style"
				: "Click to edit Master text styles";
	return sp(
		{ id, name: `${placeholderName(spec)} ${id - 1}` },
		ph(spec),
		xfrm(spec.frame),
		txBody(spec.body ?? {}, spec.level1 ?? "", paragraph(prompt)),
	);
}

/** A slide layout part. */
export function layoutXml(name: LayoutName): string {
	const { type, placeholders } = layout(name);
	const own = placeholders.map((spec, index) => layoutShape(spec, index + 2));
	const footers = FOOTERS.map((spec, index) => footerShape(spec, placeholders.length + index + 2));
	return (
		HEAD +
		tag(
			"p:sldLayout",
			{ ...PML, type, preserve: 1 },
			tag("p:cSld", { name }, tag("p:spTree", {}, TREE_START, ...own, ...footers)),
			MASTER_MAP,
		)
	);
}

// The slide master and the other masters

/** Text style levels 1 to 9, each made by `level`. */
function levels(level: (n: number) => string): string {
	return [1, 2, 3, 4, 5, 6, 7, 8, 9].map(level).join("");
}

const runDefaults = (size: number, font: "mj" | "mn") =>
	tag(
		"a:defRPr",
		{ sz: size, kern: 1200 },
		tag("a:solidFill", {}, tag("a:schemeClr", { val: "tx1" })),
		tag("a:latin", { typeface: `+${font}-lt` }),
		tag("a:ea", { typeface: `+${font}-ea` }),
		tag("a:cs", { typeface: `+${font}-cs` }),
	);
const LEVEL = { defTabSz: 914400, rtl: 0, eaLnBrk: 1, latinLnBrk: 0, hangingPunct: 1 };
const BODY_SIZES = [2800, 2400, 2000, 1800, 1800, 1800, 1800, 1800, 1800];

/** Plain text levels, as the presentation's default text style and the master's other style give them. */
export function plainLevels(size: number): string {
	return levels((n) =>
		tag(`a:lvl${n}pPr`, { marL: (n - 1) * 457200, algn: "l", ...LEVEL }, runDefaults(size, "mn")),
	);
}

const TEXT_STYLES = tag(
	"p:txStyles",
	{},
	tag(
		"p:titleStyle",
		{},
		tag(
			"a:lvl1pPr",
			{ algn: "l", ...LEVEL },
			'<a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/>',
			runDefaults(4400, "mj"),
		),
	),
	tag(
		"p:bodyStyle",
		{},
		levels((n) =>
			tag(
				`a:lvl${n}pPr`,
				{ marL: 228600 + (n - 1) * 457200, indent: -228600, algn: "l", ...LEVEL },
				`<a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPts val="${n === 1 ? 1000 : 500}"/></a:spcBef><a:buFontTx/><a:buChar char="•"/>`,
				runDefaults(BODY_SIZES[n - 1] ?? 1800, "mn"),
			),
		),
	),
	tag("p:otherStyle", {}, '<a:defPPr><a:defRPr lang="en-US"/></a:defPPr>', plainLevels(1800)),
);

const COLOUR_MAP = tag("p:clrMap", {
	bg1: "lt1",
	tx1: "dk1",
	bg2: "lt2",
	tx2: "dk2",
	accent1: "accent1",
	accent2: "accent2",
	accent3: "accent3",
	accent4: "accent4",
	accent5: "accent5",
	accent6: "accent6",
	hlink: "hlink",
	folHlink: "folHlink",
});

const RECTANGLE = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';

/** The slide master part: its placeholders, the ids of its layouts' relationships and its text styles. */
export function masterXml(layoutRelationships: readonly string[]): string {
	const body = txBody(
		{ anchor: "t" },
		"",
		...[
			"Click to edit Master text styles",
			"Second level",
			"Third level",
			"Fourth level",
			"Fifth level",
		].map((text, level) => paragraph(text, level === 0 ? "" : tag("a:pPr", { lvl: level }))),
	);
	const shapes = [
		sp(
			{ id: 2, name: "Title Placeholder 1" },
			tag("p:ph", { type: "title" }),
			`${xfrm(MASTER_TITLE)}${RECTANGLE}`,
			txBody({ anchor: "ctr" }, "", paragraph("Click to edit Master title style")),
		),
		sp(
			{ id: 3, name: "Text Placeholder 2" },
			tag("p:ph", { type: "body", idx: 1 }),
			`${xfrm(MASTER_BODY)}${RECTANGLE}`,
			body,
		),
		...FOOTERS.map((spec, index) =>
			footerShape({ ...spec, index: index + 2 }, index + 4, spec.frame),
		),
	];
	const ids = layoutRelationships.map((id, index) =>
		tag("p:sldLayoutId", { id: 2147483649 + index, "r:id": id }),
	);
	return (
		HEAD +
		tag(
			"p:sldMaster",
			{ ...PML },
			tag(
				"p:cSld",
				{},
				'<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>',
				tag("p:spTree", {}, TREE_START, ...shapes),
			),
			COLOUR_MAP,
			tag("p:sldLayoutIdLst", {}, ...ids),
			TEXT_STYLES,
		)
	);
}

/** The placeholders of the notes master (all six) or the handout master (header, date, footer and number), on a 540 x 720 pt page. */
function otherMaster(kind: "notes" | "handout"): string {
	const corners: [string, number, Frame][] = [
		["hdr", 0, [0, 0, 2971800, 458788]],
		["dt", 1, [3884613, 0, 2971800, 458788]],
		...(kind === "notes"
			? ([
					["sldImg", 2, [685800, 1143000, 5486400, 3086100]],
					["body", 3, [685800, 4400550, 5486400, 3600450]],
				] as [string, number, Frame][])
			: []),
		["ftr", kind === "notes" ? 4 : 2, [0, 8685213, 2971800, 458787]],
		["sldNum", kind === "notes" ? 5 : 3, [3884613, 8685213, 2971800, 458787]],
	];
	const shapes = corners.map(([type, index, frame], at) => {
		const spec: PlaceholderSpec = {
			type,
			index,
			size: type === "body" || type === "sldImg" ? undefined : "quarter",
		};
		const text =
			type === "sldImg"
				? ""
				: txBody({}, "", type === "sldNum" ? FIELD("slidenum", "‹#›") : paragraph(""));
		return sp(
			{ id: at + 2, name: `${placeholderName(spec)} ${at + 1}` },
			ph(spec),
			xfrm(frame),
			...(text ? [text] : []),
		);
	});
	const element = kind === "notes" ? "p:notesMaster" : "p:handoutMaster";
	const style = kind === "notes" ? tag("p:notesStyle", {}, plainLevels(1200)) : "";
	return (
		HEAD +
		tag(
			element,
			{ ...PML },
			tag(
				"p:cSld",
				{},
				'<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>',
				tag("p:spTree", {}, TREE_START, ...shapes),
			),
			COLOUR_MAP,
			...(style ? [style] : []),
		)
	);
}

export const notesMasterXml = (): string => otherMaster("notes");
export const handoutMasterXml = (): string => otherMaster("handout");

export function notesXml(text: string): string {
	const image = sp(
		{ id: 2, name: "Slide Image Placeholder 1" },
		tag("p:ph", { type: "sldImg" }),
		"",
	);
	const notes = sp(
		{ id: 3, name: "Notes Placeholder 2" },
		tag("p:ph", { type: "body", idx: 1 }),
		"",
		txBody({}, "", ...text.split("\n").map((line) => paragraph(line))),
	);
	return (
		HEAD +
		tag(
			"p:notes",
			{ ...PML },
			tag("p:cSld", {}, tag("p:spTree", {}, TREE_START, image, notes)),
			MASTER_MAP,
		)
	);
}

export const VIEW_PROPERTIES =
	HEAD +
	tag(
		"p:viewPr",
		{ ...PML },
		'<p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr>',
		'<p:slideViewPr><p:cSldViewPr snapToGrid="0"><p:cViewPr varScale="1"><p:scale><a:sx n="100" d="100"/><a:sy n="100" d="100"/></p:scale><p:origin x="0" y="0"/></p:cViewPr><p:guideLst/></p:cSldViewPr></p:slideViewPr>',
		'<p:notesTextViewPr><p:cViewPr><p:scale><a:sx n="1" d="1"/><a:sy n="1" d="1"/></p:scale><p:origin x="0" y="0"/></p:cViewPr></p:notesTextViewPr>',
		'<p:gridSpacing cx="72000" cy="72000"/>',
	);
export const PRESENTATION_PROPERTIES = HEAD + tag("p:presentationPr", { ...PML });
export const TABLE_STYLES =
	HEAD + tag("a:tblStyleLst", { "xmlns:a": NS.a, def: "{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}" });

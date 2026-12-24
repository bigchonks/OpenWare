import {
	BODY_FRAME,
	LAYOUT_PATTERNS,
	type PlaceholderPattern,
	TITLE_FRAME,
} from "./layout-patterns.ts";
import { openwareTheme } from "./openware-theme.ts";
import {
	emptyPackage,
	type OfficePackage,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { placeholderName } from "./placeholder.ts";
import { masterColours, placeholderShape, SHEET_NAMESPACES, shapeTree } from "./sheet-xml.ts";
import { element, type XmlElement } from "./xml.ts";

const MAIN = "ppt/presentation.xml";
const MASTER = "ppt/slideMasters/slideMaster1.xml";
const THEME = "ppt/theme/theme1.xml";
const PRESENTATION_TYPE = "application/vnd.openxmlformats-officedocument.presentationml";
const THEME_TYPE = "application/vnd.openxmlformats-officedocument.theme+xml";

/** The first id a slide master or layout may have. */
const FIRST_MASTER_ID = 2_147_483_648;

/** What a master's level indents its text by, in EMU. */
const LEVEL_INDENT = 457_200;
const BULLET_INDENT = 228_600;
const BODY_SIZES = [2800, 2400, 2000, 1800, 1800, 1800, 1800, 1800, 1800];

/** The text a layout or master shows in its placeholders, which slides do not. */
const TITLE_SAMPLE = "Click to edit Master title style";
const SUBTITLE_SAMPLE = "Click to edit Master subtitle style";
const LEVEL_SAMPLES = [
	"Click to edit Master text styles",
	"Second level",
	"Third level",
	"Fourth level",
	"Fifth level",
];

/** The date, footer and slide number, which a layout holds from idx 10 and the master from idx 2. */
const FOOTERS: readonly PlaceholderPattern[] = [
	{ type: "dt", index: 0, size: "half", frame: [838_200, 6_356_350, 2_743_200, 365_125] },
	{ type: "ftr", index: 1, size: "quarter", frame: [4_038_600, 6_356_350, 4_114_800, 365_125] },
	{ type: "sldNum", index: 2, size: "quarter", frame: [8_610_600, 6_356_350, 2_743_200, 365_125] },
];

/** The colour map of a master whose pages have dark text on a light background. */
export const COLOUR_MAP = {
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
};

/** The attributes every level of a text style has. */
const LEVEL_ATTRIBUTES = {
	algn: "l",
	defTabSz: 914_400,
	rtl: 0,
	eaLnBrk: 1,
	latinLnBrk: 0,
	hangingPunct: 1,
};

function runDefaults(size: number, font: "mj" | "mn"): XmlElement {
	return element("a:defRPr", { sz: size, kern: 1200 }, [
		element("a:solidFill", {}, [element("a:schemeClr", { val: "tx1" })]),
		element("a:latin", { typeface: `+${font}-lt` }),
		element("a:ea", { typeface: `+${font}-ea` }),
		element("a:cs", { typeface: `+${font}-cs` }),
	]);
}

function spacing(name: string, unit: "a:spcPct" | "a:spcPts", val: number): XmlElement {
	return element(name, {}, [element(unit, { val })]);
}

function titleStyle(): XmlElement {
	return element("p:titleStyle", {}, [
		element("a:lvl1pPr", LEVEL_ATTRIBUTES, [
			spacing("a:lnSpc", "a:spcPct", 90_000),
			spacing("a:spcBef", "a:spcPct", 0),
			element("a:buNone"),
			runDefaults(4400, "mj"),
		]),
	]);
}

function bodyLevel(size: number, index: number): XmlElement {
	const attributes = {
		marL: BULLET_INDENT + index * LEVEL_INDENT,
		indent: -BULLET_INDENT,
		...LEVEL_ATTRIBUTES,
	};
	return element(`a:lvl${index + 1}pPr`, attributes, [
		spacing("a:lnSpc", "a:spcPct", 90_000),
		spacing("a:spcBef", "a:spcPts", index === 0 ? 1000 : 500),
		element("a:buFontTx"),
		element("a:buChar", { char: "•" }),
		runDefaults(size, "mn"),
	]);
}

/** The levels of text that is in no title or body, without bullets. `size` is in hundredths of a point. */
export function plainLevels(size: number): XmlElement[] {
	const language = element("a:defPPr", {}, [element("a:defRPr", { lang: "en-US" })]);
	const levels = BODY_SIZES.map((_, index) =>
		element(`a:lvl${index + 1}pPr`, { marL: index * LEVEL_INDENT, ...LEVEL_ATTRIBUTES }, [
			runDefaults(size, "mn"),
		]),
	);
	return [language, ...levels];
}

function sampleParagraph(text: string, level = 0): XmlElement {
	return element("a:p", {}, [
		element("a:pPr", { lvl: level === 0 ? undefined : level }),
		element("a:r", {}, [element("a:rPr", { lang: "en-US" }), element("a:t", {}, [text])]),
	]);
}

/** A paragraph holding the slide number, as masters show it. */
export function numberParagraph(): XmlElement {
	const field = { id: "{7F0C2B5E-3D1A-4E8B-9C6F-2A4D8E1B5C70}", type: "slidenum" };
	return element("a:p", {}, [
		element("a:fld", field, [element("a:rPr", { lang: "en-US" }), element("a:t", {}, ["‹#›"])]),
	]);
}

function sampleText({ type }: PlaceholderPattern, onMaster: boolean): XmlElement[] {
	if (type === "sldNum") return [numberParagraph()];
	if (type === "dt" || type === "ftr") return [element("a:p")];
	if (type === "title" || type === "ctrTitle") return [sampleParagraph(TITLE_SAMPLE)];
	if (type === "subTitle") return [sampleParagraph(SUBTITLE_SAMPLE)];
	const samples = onMaster ? LEVEL_SAMPLES : LEVEL_SAMPLES.slice(0, 1);
	return samples.map((text, level) => sampleParagraph(text, level));
}

/** An a:xfrm with a left, top, width and height in EMU. */
export function frameXml([x, y, cx, cy]: readonly [number, number, number, number]): XmlElement {
	return element("a:xfrm", {}, [element("a:off", { x, y }), element("a:ext", { cx, cy })]);
}

function patternShape(pattern: PlaceholderPattern, id: number, onMaster: boolean): XmlElement {
	const { type, index, size, vertical, frame, body, level } = pattern;
	const mark = element("p:ph", {
		type: type === "obj" ? undefined : type,
		orient: vertical ? "vert" : undefined,
		sz: size,
		idx: index === 0 ? undefined : index,
	});
	const rectangle = element("a:prstGeom", { prst: "rect" }, [element("a:avLst")]);
	const name = placeholderName({ type, index, vertical: vertical ?? false });
	return placeholderShape({
		id,
		name: onMaster && type === "title" ? "Title Placeholder" : name,
		mark,
		properties: [
			...(frame === undefined ? [] : [frameXml(frame)]),
			...(onMaster ? [rectangle] : []),
		],
		text: [
			element("a:bodyPr", body),
			element("a:lstStyle", {}, level === undefined ? [] : [level]),
			...sampleText(pattern, onMaster),
		],
	});
}

/** Placeholders and, after them, the footers with their idx from `firstFooter`, as shapes. */
function patternShapes(
	placeholders: readonly PlaceholderPattern[],
	firstFooter: number,
	onMaster: boolean,
): XmlElement[] {
	const footers = FOOTERS.map(({ frame, ...footer }) => ({
		...footer,
		index: footer.index + firstFooter,
		...(onMaster && frame !== undefined ? { frame } : {}),
	}));
	return [...placeholders, ...footers].map((pattern, at) =>
		patternShape(pattern, at + 2, onMaster),
	);
}

function masterXml(layoutIds: readonly string[]): XmlElement {
	const placeholders: PlaceholderPattern[] = [
		{ type: "title", index: 0, frame: TITLE_FRAME, body: { anchor: "ctr" } },
		{ type: "body", index: 1, frame: BODY_FRAME },
	];
	const background = element("p:bg", {}, [
		element("p:bgRef", { idx: 1001 }, [element("a:schemeClr", { val: "bg1" })]),
	]);
	const ids = layoutIds.map((id, index) =>
		element("p:sldLayoutId", { id: FIRST_MASTER_ID + 1 + index, "r:id": id }),
	);
	return element("p:sldMaster", SHEET_NAMESPACES, [
		element("p:cSld", {}, [background, shapeTree(patternShapes(placeholders, 2, true))]),
		element("p:clrMap", COLOUR_MAP),
		element("p:sldLayoutIdLst", {}, ids),
		element("p:txStyles", {}, [
			titleStyle(),
			element("p:bodyStyle", {}, BODY_SIZES.map(bodyLevel)),
			element("p:otherStyle", {}, plainLevels(1800)),
		]),
	]);
}

function layoutXml({ name, type, placeholders }: (typeof LAYOUT_PATTERNS)[number]): XmlElement {
	return element("p:sldLayout", { ...SHEET_NAMESPACES, type, preserve: 1 }, [
		element("p:cSld", { name }, [shapeTree(patternShapes(placeholders, 10, false))]),
		masterColours(),
	]);
}

/** Adds the eleven layouts, each related to the master and it to them, and gives the ids of its relationships. */
function addLayouts(start: OfficePackage): { pack: OfficePackage; ids: string[] } {
	let pack = start;
	const ids: string[] = [];
	LAYOUT_PATTERNS.forEach((pattern, index) => {
		const path = `ppt/slideLayouts/slideLayout${index + 1}.xml`;
		pack = withPart(pack, path, layoutXml(pattern));
		pack = withContentType(pack, path, `${PRESENTATION_TYPE}.slideLayout+xml`);
		pack = relateParts(pack, path, "slideMaster", MASTER).pack;
		const related = relateParts(pack, MASTER, "slideLayout", path);
		pack = related.pack;
		ids.push(related.id);
	});
	return { pack, ids };
}

function presentationXml(masterId: string): XmlElement {
	return element("p:presentation", { ...SHEET_NAMESPACES, saveSubsetFonts: 1 }, [
		element("p:sldMasterIdLst", {}, [
			element("p:sldMasterId", { id: FIRST_MASTER_ID, "r:id": masterId }),
		]),
		element("p:sldIdLst"),
		element("p:sldSz", { cx: 12_192_000, cy: 6_858_000 }),
		element("p:notesSz", { cx: 6_858_000, cy: 9_144_000 }),
		element("p:defaultTextStyle", {}, plainLevels(1800)),
	]);
}

/** The package of a presentation without slides: the Openware theme, one slide master and its eleven layouts, at 960 x 540 pt. */
export function newPresentationPackage(): OfficePackage {
	const layouts = addLayouts(emptyPackage());
	let pack = withPart(layouts.pack, MASTER, masterXml(layouts.ids));
	pack = withContentType(pack, MASTER, `${PRESENTATION_TYPE}.slideMaster+xml`);
	pack = withPart(pack, THEME, openwareTheme());
	pack = withContentType(pack, THEME, THEME_TYPE);
	pack = relateParts(pack, MASTER, "theme", THEME).pack;
	const master = relateParts(pack, MAIN, "slideMaster", MASTER);
	pack = relateParts(master.pack, MAIN, "theme", THEME).pack;
	pack = withPart(pack, MAIN, presentationXml(master.id));
	pack = withContentType(pack, MAIN, `${PRESENTATION_TYPE}.presentation.main+xml`);
	return relateParts(pack, "", "officeDocument", MAIN).pack;
}

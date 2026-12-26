import type { BuiltInTheme } from "./built-in-themes.ts";
import { listLayout, listMaster } from "./change-masters.ts";
import {
	BODY_FRAME,
	LAYOUT_PATTERNS,
	type PlaceholderPattern,
	sized,
	TITLE_FRAME,
} from "./layout-patterns.ts";
import {
	freePartPath,
	type OfficePackage,
	readPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { placeholderName } from "./placeholder.ts";
import { mainPart } from "./presentation.ts";
import { masterColours, placeholderShape, SHEET_NAMESPACES, shapeTree } from "./sheet-xml.ts";
import { numberField } from "./text-field.ts";
import { themePart } from "./theme-part.ts";
import { swappedMap } from "./theme-variant.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

const PRESENTATION_TYPE = "application/vnd.openxmlformats-officedocument.presentationml";
const THEME_TYPE = "application/vnd.openxmlformats-officedocument.theme+xml";

/** The width and height that the layouts are drawn for, in EMU. */
export const USUAL_SIZE = { cx: 12_192_000, cy: 6_858_000 } as const;

/** The size of slides as shares of the usual width and height. */
interface Scale {
	readonly across: number;
	readonly down: number;
}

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

/** The size of dates, headers, footers and page numbers, in hundredths of a point. */
export const FOOTER_SIZE = 1200;

/** The date, footer and slide number, which a layout holds from idx 10 and the master, which gives them their look, from idx 2. */
const FOOTERS = [
	{ type: "dt", size: "half", frame: [838_200, 6_356_350, 2_743_200, 365_125], align: "l" },
	{ type: "ftr", size: "quarter", frame: [4_038_600, 6_356_350, 4_114_800, 365_125], align: "ctr" },
	{
		type: "sldNum",
		size: "quarter",
		frame: [8_610_600, 6_356_350, 2_743_200, 365_125],
		align: "r",
	},
] as const;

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
	return element("a:p", {}, [numberField(element("a:rPr", { lang: "en-US" }))]);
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

/** A pattern with its frame at the size of the slides. */
function scaled(pattern: PlaceholderPattern, { across, down }: Scale): PlaceholderPattern {
	if (pattern.frame === undefined) return pattern;
	const [x, y, cx, cy] = pattern.frame;
	const [left, width] = [Math.round(x * across), Math.round(cx * across)];
	const [top, height] = [Math.round(y * down), Math.round(cy * down)];
	return { ...pattern, frame: [left, top, width, height] };
}

/** Placeholders and, after them, the footers, as the shapes of a layout or, with `onMaster`, of the master. */
function patternShapes(
	placeholders: readonly PlaceholderPattern[],
	scale: Scale,
	onMaster: boolean,
): XmlElement[] {
	const firstFooter = onMaster ? 2 : 10;
	const footers = FOOTERS.map(({ type, size, frame, align }, at): PlaceholderPattern => {
		const footer = { type, size, index: at + firstFooter };
		if (!onMaster) return footer;
		return {
			...footer,
			frame,
			body: { anchor: "ctr" },
			level: sized(FOOTER_SIZE, { algn: align }),
		};
	});
	return [...placeholders, ...footers].map((pattern, at) =>
		patternShape(scaled(pattern, scale), at + 2, onMaster),
	);
}

/** A slide master's root element, without layouts. */
function masterXml({ isDark = false }: BuiltInTheme, scale: Scale): XmlElement {
	const placeholders: PlaceholderPattern[] = [
		{ type: "title", index: 0, frame: TITLE_FRAME, body: { anchor: "ctr" } },
		{ type: "body", index: 1, frame: BODY_FRAME },
	];
	const background = element("p:bg", {}, [
		element("p:bgRef", { idx: 1001 }, [element("a:schemeClr", { val: "bg1" })]),
	]);
	return element("p:sldMaster", SHEET_NAMESPACES, [
		element("p:cSld", {}, [background, shapeTree(patternShapes(placeholders, scale, true))]),
		element("p:clrMap", isDark ? swappedMap(COLOUR_MAP) : COLOUR_MAP),
		element("p:txStyles", {}, [
			titleStyle(),
			element("p:bodyStyle", {}, BODY_SIZES.map(bodyLevel)),
			element("p:otherStyle", {}, plainLevels(1800)),
		]),
	]);
}

function layoutXml(
	{ name, type, placeholders }: (typeof LAYOUT_PATTERNS)[number],
	scale: Scale,
): XmlElement {
	return element("p:sldLayout", { ...SHEET_NAMESPACES, type, preserve: 1 }, [
		element("p:cSld", { name }, [shapeTree(patternShapes(placeholders, scale, false))]),
		masterColours(),
	]);
}

/** The size of the presentation's slides against the one that the layouts are drawn for. */
function slideScale(pack: OfficePackage): Scale {
	const size = findChild(readPart(pack, mainPart(pack)), "p:sldSz");
	return {
		across: numberAttribute(size, "cx", USUAL_SIZE.cx) / USUAL_SIZE.cx,
		down: numberAttribute(size, "cy", USUAL_SIZE.cy) / USUAL_SIZE.cy,
	};
}

/** Adds the eleven layouts to the slide master at `master`. */
function addLayouts(start: OfficePackage, master: string, scale: Scale): OfficePackage {
	return LAYOUT_PATTERNS.reduce((before, pattern) => {
		const path = freePartPath(before, "ppt/slideLayouts/slideLayout");
		let pack = withPart(before, path, layoutXml(pattern, scale));
		pack = withContentType(pack, path, `${PRESENTATION_TYPE}.slideLayout+xml`);
		pack = relateParts(pack, path, "slideMaster", master).pack;
		return listLayout(pack, master, path);
	}, start);
}

/** Adds a slide master in a built-in theme with the eleven layouts, at the size of the presentation's slides. Gives the paths of its part and its theme's too. */
export function addMaster(
	start: OfficePackage,
	theme: BuiltInTheme,
): { pack: OfficePackage; path: string; theme: string } {
	const scale = slideScale(start);
	const path = freePartPath(start, "ppt/slideMasters/slideMaster");
	const themePath = freePartPath(start, "ppt/theme/theme");
	let pack = withPart(start, path, masterXml(theme, scale));
	pack = withContentType(pack, path, `${PRESENTATION_TYPE}.slideMaster+xml`);
	pack = addLayouts(listMaster(pack, path), path, scale);
	pack = withPart(pack, themePath, themePart(theme));
	pack = withContentType(pack, themePath, THEME_TYPE);
	return { pack: relateParts(pack, path, "theme", themePath).pack, path, theme: themePath };
}

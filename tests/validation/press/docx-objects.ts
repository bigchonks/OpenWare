import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import type { ChartSpec } from "../../harness/office/chart.ts";
import { emu, NS, tag } from "../../harness/office/package.ts";
import type { BlockSpec } from "./docx-spec.ts";
import { W, w } from "./docx-xml.ts";

// The drawings of the documents the tests make: pictures, shapes, text boxes, lines and charts, in
// line with text or floating, in the elements the familiar desktop editor writes.

/** A picture, shape, text box, line or chart. Lengths in points. */
export interface ObjectSpec {
	/** As the Selection pane names it, such as Rectangle 1; its number is its id in the file too. */
	readonly name: string;
	readonly width: number;
	readonly height: number;
	/** Its place from the page's top-left corner, both given for a floating object; without them it is in line with text. */
	readonly left?: number;
	readonly top?: number;
	/** How text goes round a floating one, in-front unless given. */
	readonly wrapping?: "square" | "tight" | "through" | "top-and-bottom" | "behind" | "in-front";
	/** A picture to show, a .png or .jpg, instead of a shape. */
	readonly picture?: HeadlessFile;
	/** A clustered column chart of one series instead of a shape, its data in an embedded workbook. */
	readonly chart?: ChartSpec;
	/** Its a:prstGeom preset, rect unless given; line for a line. */
	readonly geometry?: string;
	/** A text box (wps:cNvSpPr txBox), which has no shape style: without fill or line given it shows none. */
	readonly textBox?: boolean;
	/** Its own fill: a theme colour as a:schemeClr names it, such as accent1, #RRGGBB, or none; left out, its shape style's, Accent 1. */
	readonly fill?: string;
	/** Its own outline, its colour written as fill's, or none; left out, its shape style's. */
	readonly line?: { readonly colour: string; readonly width: number } | "none";
	/** Its text, Normal paragraphs; a shape's is centred in Background 1 as its style has it. */
	readonly text?: readonly BlockSpec[];
	readonly altText?: string;
	readonly hidden?: boolean;
	/** Degrees clockwise. */
	readonly rotation?: number;
}

/** What writing an object needs of the document it goes in. */
export interface ObjectContext {
	/** Adds the picture, or the chart with its workbook, and returns the id of the relationship to it. */
	media(object: ObjectSpec): string;
	/** The w:p and w:tbl elements of a text. */
	blocks(blocks: readonly BlockSpec[]): string;
	/** The number of the drawing, from 1, which is its place in the drawing order. */
	readonly order: number;
}

const STYLE =
	'<wps:style><a:lnRef idx="2"><a:schemeClr val="accent1"><a:shade val="15000"/></a:schemeClr></a:lnRef><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></wps:style>';
const POLYGON = tag(
	"wp:wrapPolygon",
	{ edited: 0 },
	'<wp:start x="0" y="0"/><wp:lineTo x="0" y="21600"/><wp:lineTo x="21600" y="21600"/><wp:lineTo x="21600" y="0"/><wp:lineTo x="0" y="0"/>',
);
const WRAPS: Record<string, string> = {
	square: '<wp:wrapSquare wrapText="bothSides"/>',
	tight: tag("wp:wrapTight", { wrapText: "bothSides" }, POLYGON),
	through: tag("wp:wrapThrough", { wrapText: "bothSides" }, POLYGON),
	"top-and-bottom": "<wp:wrapTopAndBottom/>",
};

function fillXml(fill: string): string {
	if (fill === "none") return "<a:noFill/>";
	const colour = fill.startsWith("#")
		? tag("a:srgbClr", { val: fill.slice(1).toUpperCase() })
		: tag("a:schemeClr", { val: fill });
	return tag("a:solidFill", {}, colour);
}

function lineXml(line: ObjectSpec["line"]): string {
	if (line === undefined) return "";
	if (line === "none") return "<a:ln><a:noFill/></a:ln>";
	return tag("a:ln", { w: emu(line.width) }, fillXml(line.colour));
}

function geometry(object: ObjectSpec, preset: string): string {
	const rotation = object.rotation === undefined ? undefined : Math.round(object.rotation * 60_000);
	const extent = tag("a:ext", { cx: emu(object.width), cy: emu(object.height) });
	return (
		tag("a:xfrm", { rot: rotation }, '<a:off x="0" y="0"/>', extent) +
		tag("a:prstGeom", { prst: preset }, "<a:avLst/>")
	);
}

function pictureXml(object: ObjectSpec, context: ObjectContext): string {
	const names = tag("pic:cNvPr", { id: idOf(object, context), name: object.picture?.name });
	return tag(
		"pic:pic",
		{ "xmlns:pic": "http://schemas.openxmlformats.org/drawingml/2006/picture" },
		tag("pic:nvPicPr", {}, names, "<pic:cNvPicPr/>"),
		tag(
			"pic:blipFill",
			{},
			tag("a:blip", { "r:embed": context.media(object) }),
			"<a:stretch><a:fillRect/></a:stretch>",
		),
		tag("pic:spPr", {}, geometry(object, "rect"), lineXml(object.line)),
	);
}

function shapeXml(object: ObjectSpec, context: ObjectContext): string {
	const box = object.textBox === true;
	const none = box ? "none" : undefined;
	const fill = object.fill ?? none;
	const text = object.text === undefined ? "" : context.blocks(object.text);
	const line = (object.geometry ?? "rect") === "line";
	return tag(
		"wps:wsp",
		{},
		line ? "<wps:cNvCnPr/>" : tag("wps:cNvSpPr", { txBox: box ? 1 : undefined }),
		tag(
			"wps:spPr",
			{},
			geometry(object, object.geometry ?? "rect"),
			fill === undefined ? "" : fillXml(fill),
			lineXml(object.line ?? none),
		),
		box ? "" : STYLE,
		text === "" ? "" : tag("wps:txbx", {}, w("txbxContent", {}, text)),
		tag(
			"wps:bodyPr",
			{
				...{ rot: 0, vert: "horz", wrap: "square" },
				...{ lIns: 91440, tIns: 45720, rIns: 91440, bIns: 45720 },
				...{ anchor: box ? "t" : "ctr", anchorCtr: 0 },
			},
			"<a:noAutofit/>",
		),
	);
}

function idOf(object: ObjectSpec, context: ObjectContext): number {
	const number = Number(object.name.match(/\d+$/)?.[0] ?? 0);
	return number > 0 ? number : 1000 + context.order;
}

function graphic(object: ObjectSpec, context: ObjectContext): string {
	const data = (uri: string, content: string) =>
		tag("a:graphic", { "xmlns:a": NS.a }, tag("a:graphicData", { uri }, content));
	if (object.picture !== undefined) {
		return data(
			"http://schemas.openxmlformats.org/drawingml/2006/picture",
			pictureXml(object, context),
		);
	}
	if (object.chart !== undefined) {
		return data(NS.c, tag("c:chart", { "xmlns:c": NS.c, "r:id": context.media(object) }));
	}
	return data(W.wps, shapeXml(object, context));
}

/** The attributes and content of a floating object's wp:anchor before its wp:extent. */
function position(object: ObjectSpec): string {
	const axis = (name: string, offset: number) =>
		tag(name, { relativeFrom: "page" }, tag("wp:posOffset", {}, String(emu(offset))));
	return (
		'<wp:simplePos x="0" y="0"/>' +
		axis("wp:positionH", object.left ?? 0) +
		axis("wp:positionV", object.top ?? 0)
	);
}

/** The run content that draws an object: a w:drawing, in mc:AlternateContent for a shape. */
export function objectXml(object: ObjectSpec, context: ObjectContext): string {
	const extent = tag("wp:extent", { cx: emu(object.width), cy: emu(object.height) });
	const effect = '<wp:effectExtent l="0" t="0" r="0" b="0"/>';
	const names = tag("wp:docPr", {
		id: idOf(object, context),
		name: object.name,
		descr: object.altText,
		hidden: object.hidden ? 1 : undefined,
	});
	const drawn = `${names}<wp:cNvGraphicFramePr/>${graphic(object, context)}`;
	const floats = object.left !== undefined && object.top !== undefined;
	const wrapping = object.wrapping ?? "in-front";
	const side = ["square", "tight", "through"].includes(wrapping) ? 114300 : 0;
	const frame = floats
		? tag(
				"wp:anchor",
				{
					...{ distT: 0, distB: 0, distL: side, distR: side, simplePos: 0 },
					relativeHeight: 251659264 + context.order * 1024,
					behindDoc: wrapping === "behind" ? 1 : 0,
					...{ locked: 0, layoutInCell: 1, allowOverlap: 1 },
				},
				position(object),
				extent,
				effect,
				WRAPS[wrapping] ?? "<wp:wrapNone/>",
				drawn,
			)
		: tag("wp:inline", { distT: 0, distB: 0, distL: 0, distR: 0 }, extent, effect, drawn);
	const drawing = w("drawing", {}, frame);
	if (object.picture !== undefined || object.chart !== undefined) return drawing;
	return tag("mc:AlternateContent", {}, tag("mc:Choice", { Requires: "wps" }, drawing));
}

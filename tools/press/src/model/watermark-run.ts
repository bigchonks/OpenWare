import { AUTO_SIZE, type WatermarkShape, type WatermarkText } from "./read-watermark.ts";
import { VML_NAMESPACES } from "./vml.ts";
import { element, type XmlElement } from "./xml.ts";

const WORD_DRAWING = "urn:schemas-microsoft-com:office:word";

/** The numbers that VML knows its types of shape by. */
const WORDS_TYPE = 136;
const PICTURE_TYPE = 75;

/** The first number that Word gives a shape of a header. */
const FIRST_SHAPE = 2048;

/** How a washed-out picture is written: less contrast, and more light. */
const WASHOUT = { gain: "19661f", blacklevel: "22938f" };

/** The type of the shapes that stretch words over their place. */
function wordsType(): XmlElement {
	const formulas = [
		"sum #0 0 10800",
		"prod #0 2 1",
		"sum 21600 0 @1",
		"sum 0 0 @2",
		"sum 21600 0 @3",
		"if @0 @3 0",
		"if @0 21600 @1",
		"if @0 0 @2",
		"if @0 @4 21600",
		"mid @5 @6",
		"mid @8 @5",
		"mid @7 @8",
		"mid @6 @7",
		"sum @6 0 @5",
	];
	const type = {
		id: `_x0000_t${WORDS_TYPE}`,
		coordsize: "21600,21600",
		"o:spt": WORDS_TYPE,
		adj: "10800",
		path: "m@7,l@8,m@5,21600l@6,21600e",
	};
	return element("v:shapetype", type, [
		element(
			"v:formulas",
			{},
			formulas.map((eqn) => element("v:f", { eqn })),
		),
		element("v:path", {
			textpathok: "t",
			"o:connecttype": "custom",
			"o:connectlocs": "@9,0;@10,10800;@11,21600;@12,10800",
			"o:connectangles": "270,180,90,0",
		}),
		element("v:textpath", { on: "t", fitshape: "t" }),
		element("o:lock", { "v:ext": "edit", text: "t", shapetype: "t" }),
	]);
}

/** The type of the shapes that show a picture. */
function pictureType(): XmlElement {
	const type = {
		id: `_x0000_t${PICTURE_TYPE}`,
		coordsize: "21600,21600",
		"o:spt": PICTURE_TYPE,
		"o:preferrelative": "t",
		path: "m@4@5l@4@11@9@11@9@5xe",
		filled: "f",
		stroked: "f",
	};
	const formulas = [
		"if lineDrawn pixelLineWidth 0",
		"sum @0 1 0",
		"sum 0 0 @1",
		"prod @2 1 2",
		"prod @3 21600 pixelWidth",
		"prod @3 21600 pixelHeight",
		"sum @0 0 1",
		"prod @6 1 2",
		"prod @7 21600 pixelWidth",
		"sum @8 21600 0",
		"prod @7 21600 pixelHeight",
		"sum @10 21600 0",
	];
	return element("v:shapetype", type, [
		element("v:stroke", { joinstyle: "miter" }),
		element(
			"v:formulas",
			{},
			formulas.map((eqn) => element("v:f", { eqn })),
		),
		element("v:path", { "o:extrusionok": "f", gradientshapeok: "t", "o:connecttype": "rect" }),
		element("o:lock", { "v:ext": "edit", aspectratio: "t" }),
	]);
}

/** The style of a shape in the middle between the margins, behind the text. */
function placeStyle({ width, height, rotation }: WatermarkShape): string {
	return [
		"position:absolute",
		"margin-left:0",
		"margin-top:0",
		`width:${width.toFixed(2)}pt`,
		`height:${height.toFixed(2)}pt`,
		...(rotation === 0 ? [] : [`rotation:${rotation}`]),
		"z-index:-251658752",
		"mso-position-horizontal:center",
		"mso-position-horizontal-relative:margin",
		"mso-position-vertical:center",
		"mso-position-vertical-relative:margin",
	].join(";");
}

/** What a shape of words holds. */
function wordsContent({ text, font, size, semitransparent }: WatermarkText): XmlElement[] {
	const points = size === "Auto" ? AUTO_SIZE : size;
	return [
		...(semitransparent ? [element("v:fill", { opacity: ".5" })] : []),
		element("v:textpath", { style: `font-family:"${font}";font-size:${points}pt`, string: text }),
	];
}

/** The shape that draws a watermark, the `number`th of its document, after its type. */
function shapeElements(shape: WatermarkShape, number: number): XmlElement[] {
	const { look } = shape;
	const style = placeStyle(shape);
	const wrap = element("w10:wrap", { anchorx: "margin", anchory: "margin" });
	const common = { "o:spid": `_x0000_s${FIRST_SHAPE + number}`, style, "o:allowincell": "f" };
	if (look.kind === "text") {
		const id = `PowerPlusWaterMarkObject${number}`;
		const type = `#_x0000_t${WORDS_TYPE}`;
		const own = { id, type, ...common, fillcolor: look.colour.toLowerCase(), stroked: "f" };
		return [wordsType(), element("v:shape", own, [...wordsContent(look), wrap])];
	}
	const { relation, title, washout } = look;
	const own = { id: `WordPictureWatermark${number}`, type: `#_x0000_t${PICTURE_TYPE}`, ...common };
	const image = { "r:id": relation, "o:title": title, ...(washout ? WASHOUT : {}) };
	return [pictureType(), element("v:shape", own, [element("v:imagedata", image), wrap])];
}

/** The run that draws a watermark in a header, the `number`th of its document, named so that word processors find it as one. */
export function watermarkRun(shape: WatermarkShape, number: number): XmlElement {
	const names = { ...VML_NAMESPACES, "xmlns:w10": WORD_DRAWING };
	return element("w:r", {}, [
		element("w:rPr", {}, [element("w:noProof")]),
		element("w:pict", names, shapeElements(shape, number)),
	]);
}

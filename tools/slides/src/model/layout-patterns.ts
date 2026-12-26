import { element, type XmlElement } from "./xml.ts";

/** A placeholder of a layout or the master of a new presentation. */
export interface PlaceholderPattern {
	/** Its type as p:ph names it, obj for a content placeholder. */
	readonly type: string;
	readonly index: number;
	readonly size?: "half" | "quarter";
	readonly vertical?: boolean;
	/** Its left, top, width and height in EMU; left out, its master's. */
	readonly frame?: readonly [number, number, number, number];
	/** Attributes of its a:bodyPr. */
	readonly body?: Readonly<Record<string, string>>;
	/** The style of its first list level, where it is its own. */
	readonly level?: XmlElement;
}

interface LayoutPattern {
	readonly name: string;
	/** Its kind as p:sldLayout's type names it. */
	readonly type: string;
	readonly placeholders: readonly PlaceholderPattern[];
}

export const TITLE_FRAME = [838_200, 365_125, 10_515_600, 1_325_563] as const;
export const BODY_FRAME = [838_200, 1_825_625, 10_515_600, 4_351_338] as const;

/** A first list level with a text size in hundredths of a point. */
export function sized(size: number, attributes: Readonly<Record<string, string>> = {}): XmlElement {
	return element("a:lvl1pPr", attributes, [element("a:defRPr", { sz: size })]);
}

/** A first list level without a bullet or the room for one. */
function plain(size: number, { bold = false, centred = false } = {}): XmlElement {
	const attributes = { marL: 0, indent: 0, algn: centred ? "ctr" : undefined };
	return element("a:lvl1pPr", attributes, [
		element("a:buNone"),
		element("a:defRPr", { sz: size, b: bold ? 1 : undefined }),
	]);
}

const BOTTOM = { anchor: "b" };
const VERTICAL = { vert: "eaVert" };
const TITLE: PlaceholderPattern = { type: "title", index: 0 };
const CAPTION_CONTENT = [5_183_188, 987_425, 6_172_200, 4_873_625] as const;

const CAPTION_TITLE: PlaceholderPattern = {
	...TITLE,
	frame: [839_788, 457_200, 3_932_237, 1_600_200],
	body: BOTTOM,
	level: sized(3200),
};

const CAPTION_TEXT: PlaceholderPattern = {
	type: "body",
	index: 2,
	size: "half",
	frame: [839_788, 2_057_400, 3_932_237, 3_811_588],
	level: plain(1600),
};

const COLUMN_HEADING = { type: "body", body: BOTTOM, level: plain(2400, { bold: true }) } as const;

/** The eleven layouts of a new presentation, in the order the Layout menu lists them. */
export const LAYOUT_PATTERNS: readonly LayoutPattern[] = [
	{
		name: "Title Slide",
		type: "title",
		placeholders: [
			{
				type: "ctrTitle",
				index: 0,
				frame: [1_524_000, 1_122_363, 9_144_000, 2_387_600],
				body: BOTTOM,
				level: sized(6000, { algn: "ctr" }),
			},
			{
				type: "subTitle",
				index: 1,
				frame: [1_524_000, 3_602_038, 9_144_000, 1_655_762],
				level: plain(2400, { centred: true }),
			},
		],
	},
	{ name: "Title and Content", type: "obj", placeholders: [TITLE, { type: "obj", index: 1 }] },
	{
		name: "Section Header",
		type: "secHead",
		placeholders: [
			{
				...TITLE,
				frame: [831_850, 1_709_738, 10_515_600, 2_852_737],
				body: BOTTOM,
				level: sized(6000),
			},
			{
				type: "body",
				index: 1,
				frame: [831_850, 4_589_463, 10_515_600, 1_500_187],
				level: plain(2400),
			},
		],
	},
	{
		name: "Two Content",
		type: "twoObj",
		placeholders: [
			TITLE,
			{ type: "obj", index: 1, size: "half", frame: [838_200, 1_825_625, 5_181_600, 4_351_338] },
			{ type: "obj", index: 2, size: "half", frame: [6_172_200, 1_825_625, 5_181_600, 4_351_338] },
		],
	},
	{
		name: "Comparison",
		type: "twoTxTwoObj",
		placeholders: [
			{ ...TITLE, frame: [839_788, 365_125, 10_515_600, 1_325_563] },
			{ ...COLUMN_HEADING, index: 1, frame: [839_788, 1_681_163, 5_157_787, 823_912] },
			{ type: "obj", index: 2, size: "half", frame: [839_788, 2_505_075, 5_157_787, 3_684_588] },
			{
				...COLUMN_HEADING,
				index: 3,
				size: "quarter",
				frame: [6_172_200, 1_681_163, 5_183_188, 823_912],
			},
			{
				type: "obj",
				index: 4,
				size: "quarter",
				frame: [6_172_200, 2_505_075, 5_183_188, 3_684_588],
			},
		],
	},
	{ name: "Title Only", type: "titleOnly", placeholders: [TITLE] },
	{ name: "Blank", type: "blank", placeholders: [] },
	{
		name: "Content with Caption",
		type: "objTx",
		placeholders: [CAPTION_TITLE, { type: "obj", index: 1, frame: CAPTION_CONTENT }, CAPTION_TEXT],
	},
	{
		name: "Picture with Caption",
		type: "picTx",
		placeholders: [
			CAPTION_TITLE,
			{ type: "pic", index: 1, frame: CAPTION_CONTENT, level: plain(3200) },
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
				...TITLE,
				vertical: true,
				frame: [8_724_900, 365_125, 2_628_900, 5_811_838],
				body: VERTICAL,
			},
			{
				type: "body",
				index: 1,
				vertical: true,
				frame: [838_200, 365_125, 7_734_300, 5_811_838],
				body: VERTICAL,
			},
		],
	},
];

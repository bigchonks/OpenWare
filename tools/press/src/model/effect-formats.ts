import { element, type XmlElement } from "./xml.ts";

/** The effect schemes, by the names that Design > Effects gives them. */
export type EffectScheme =
	| "Flat"
	| "Subtle Shadow"
	| "Raised"
	| "Glow"
	| "Reflection"
	| "Bold Lines";

/** The colour that a shape's style passes to the format it names. */
const PASSED = { val: "phClr" };
const SOLID = element("a:solidFill", {}, [element("a:schemeClr", PASSED)]);

/** The widths of the subtle, moderate and intense lines in drawing units: 0.5, 1 and 1.5 pt, or 1.5, 3 and 4.5 pt. */
const USUAL_LINES = [6350, 12_700, 19_050];
const BOLD_LINES = [19_050, 38_100, 57_150];

/** A gradient from a lighter to a darker shade of the colour passed to it, which `path` spreads. */
function gradient(path: XmlElement): XmlElement {
	const stop = (position: number, name: string, value: number) =>
		element("a:gs", { pos: position }, [
			element("a:schemeClr", PASSED, [element(name, { val: value })]),
		]);
	return element("a:gradFill", { rotWithShape: 1 }, [
		element("a:gsLst", {}, [stop(0, "a:tint", 67_000), stop(100_000, "a:shade", 78_000)]),
		path,
	]);
}

function line(width: number): XmlElement {
	return element("a:ln", { w: width, cap: "flat", cmpd: "sng", algn: "ctr" }, [
		SOLID,
		element("a:prstDash", { val: "solid" }),
		element("a:miter", { lim: 800_000 }),
	]);
}

/** A black shadow that falls straight down, its distance and blur in drawing units. */
function shadow(distance: number, blur: number): XmlElement {
	const place = { blurRad: blur, dist: distance, dir: 5_400_000, algn: "t", rotWithShape: 0 };
	const colour = element("a:srgbClr", { val: "000000" }, [element("a:alpha", { val: 35_000 })]);
	return element("a:outerShdw", place, [colour]);
}

/** A glow of 5 pt. */
const GLOW = element("a:glow", { rad: 63_500 }, [
	element("a:schemeClr", PASSED, [element("a:alpha", { val: 40_000 })]),
]);

const REFLECTION = element("a:reflection", {
	...{ blurRad: 6350, stA: 50_000, endA: 300, endPos: 35_000 },
	...{ dir: 5_400_000, sy: -100_000, algn: "bl", rotWithShape: 0 },
});

/** A Round bevel, after the camera and the light that show it. */
const ROUND_BEVEL = [
	element("a:scene3d", {}, [
		element("a:camera", { prst: "orthographicFront" }),
		element("a:lightRig", { rig: "threePt", dir: "t" }),
	]),
	element("a:sp3d", {}, [element("a:bevelT", { w: 76_200, h: 76_200, prst: "circle" })]),
];

function effectStyle(effects: readonly XmlElement[], depth: readonly XmlElement[] = []) {
	return element("a:effectStyle", {}, [element("a:effectLst", {}, effects), ...depth]);
}

const NO_EFFECT = effectStyle([]);

/** The effects of the moderate and the intense style of each scheme. The subtle style has none in any. */
const EFFECTS: Readonly<Record<EffectScheme, readonly [XmlElement, XmlElement]>> = {
	Flat: [NO_EFFECT, NO_EFFECT],
	"Subtle Shadow": [effectStyle([shadow(19_050, 38_100)]), effectStyle([shadow(38_100, 76_200)])],
	Raised: [NO_EFFECT, effectStyle([], ROUND_BEVEL)],
	Glow: [NO_EFFECT, effectStyle([GLOW])],
	Reflection: [NO_EFFECT, effectStyle([REFLECTION])],
	"Bold Lines": [NO_EFFECT, NO_EFFECT],
};

/** The effect schemes in the order that Design > Effects lists them. */
export const EFFECT_SCHEMES = Object.keys(EFFECTS) as EffectScheme[];

export function isEffectScheme(name: string): name is EffectScheme {
	return Object.hasOwn(EFFECTS, name);
}

/** The a:fmtScheme of an effect scheme: its lines and effects, and solid, linear and radial fills. */
export function effectFormats(name: EffectScheme): XmlElement {
	const linear = gradient(element("a:lin", { ang: 5_400_000, scaled: 0 }));
	const centre = { l: 50_000, t: 50_000, r: 50_000, b: 50_000 };
	const radial = gradient(element("a:path", { path: "circle" }, [element("a:fillToRect", centre)]));
	const lines = name === "Bold Lines" ? BOLD_LINES : USUAL_LINES;
	return element("a:fmtScheme", { name }, [
		element("a:fillStyleLst", {}, [SOLID, linear, linear]),
		element("a:lnStyleLst", {}, lines.map(line)),
		element("a:effectStyleLst", {}, [NO_EFFECT, ...EFFECTS[name]]),
		element("a:bgFillStyleLst", {}, [SOLID, linear, radial]),
	]);
}

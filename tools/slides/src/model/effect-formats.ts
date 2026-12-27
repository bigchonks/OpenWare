import { childElements, element, withAttribute, withElements, type XmlElement } from "./xml.ts";

/** The effect schemes, by the names and in the order that Design > Effects gives them. */
export const EFFECT_SCHEMES = [
	"Flat",
	"Subtle Shadow",
	"Raised",
	"Glow",
	"Reflection",
	"Bold Lines",
] as const;

export type EffectScheme = (typeof EFFECT_SCHEMES)[number];

/** The lists of an a:fmtScheme, in order, and those of them that an effect scheme sets. */
const FORMAT_LISTS = ["a:fillStyleLst", "a:lnStyleLst", "a:effectStyleLst", "a:bgFillStyleLst"];
const EFFECT_LISTS = ["a:lnStyleLst", "a:effectStyleLst"];

const PASSED = element("a:schemeClr", { val: "phClr" });
const SOLID = element("a:solidFill", {}, [PASSED]);

/** The widths of the subtle, moderate and intense lines, in EMU: 0.5, 1 and 1.5 pt, and 1.5, 3 and 4.5 pt. */
const USUAL_LINES = [6350, 12_700, 19_050];
const BOLD_LINES = [19_050, 38_100, 57_150];

/** A gradient from a lighter to a darker shade of the colour passed to it, which `path` spreads. */
function gradient(path: XmlElement): XmlElement {
	const stop = (position: number, name: string, value: number) =>
		element("a:gs", { pos: position }, [
			element("a:schemeClr", { val: "phClr" }, [element(name, { val: value })]),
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

/** A style of the theme's effects: its a:effectLst holding `effects`, then what draws it in three dimensions. */
function effectStyle(
	effects: readonly XmlElement[] = [],
	depth: readonly XmlElement[] = [],
): XmlElement {
	return element("a:effectStyle", {}, [element("a:effectLst", {}, effects), ...depth]);
}

/** A shadow below an object, `distance` EMU away. */
function shadow(distance: number, blur: number): XmlElement {
	const attributes = {
		blurRad: blur,
		dist: distance,
		dir: 5_400_000,
		algn: "t",
		rotWithShape: 0,
	};
	const colour = element("a:srgbClr", { val: "000000" }, [element("a:alpha", { val: 35_000 })]);
	return element("a:outerShdw", attributes, [colour]);
}

/** A glow of 5 pt in the colour passed to it. */
function glow(): XmlElement {
	const colour = element("a:schemeClr", { val: "phClr" }, [element("a:alpha", { val: 40_000 })]);
	return element("a:glow", { rad: 63_500 }, [colour]);
}

/** A reflection of the lower part of an object, which touches it. */
function reflection(): XmlElement {
	return element("a:reflection", {
		blurRad: 6350,
		stA: 50_000,
		endA: 300,
		endPos: 35_000,
		dir: 5_400_000,
		sy: -100_000,
		algn: "bl",
		rotWithShape: 0,
	});
}

/** A Round bevel, with the camera and light that it is seen by. */
function roundBevel(): XmlElement[] {
	return [
		element("a:scene3d", {}, [
			element("a:camera", { prst: "orthographicFront" }),
			element("a:lightRig", { rig: "threePt", dir: "t" }),
		]),
		element("a:sp3d", {}, [element("a:bevelT", { w: 76_200, h: 76_200, prst: "circle" })]),
	];
}

/** The subtle, moderate and intense effects of each scheme. */
function effectStyles(scheme: EffectScheme): XmlElement[] {
	const none = effectStyle();
	switch (scheme) {
		case "Subtle Shadow":
			return [none, effectStyle([shadow(19_050, 38_100)]), effectStyle([shadow(38_100, 76_200)])];
		case "Raised":
			return [none, none, effectStyle([], roundBevel())];
		case "Glow":
			return [none, none, effectStyle([glow()])];
		case "Reflection":
			return [none, none, effectStyle([reflection()])];
		default:
			return [none, none, none];
	}
}

/** A theme's a:fmtScheme with the lines and effects of `scheme`, and solid, linear and radial fills. */
export function effectFormats(scheme: EffectScheme): XmlElement {
	const linear = gradient(element("a:lin", { ang: 5_400_000, scaled: 0 }));
	const centre = { l: 50_000, t: 50_000, r: 50_000, b: 50_000 };
	const radial = gradient(element("a:path", { path: "circle" }, [element("a:fillToRect", centre)]));
	const lines = scheme === "Bold Lines" ? BOLD_LINES : USUAL_LINES;
	return element("a:fmtScheme", { name: scheme }, [
		element("a:fillStyleLst", {}, [SOLID, linear, linear]),
		element("a:lnStyleLst", {}, lines.map(line)),
		element("a:effectStyleLst", {}, effectStyles(scheme)),
		element("a:bgFillStyleLst", {}, [SOLID, linear, radial]),
	]);
}

/** A theme's a:fmtScheme with the lines and effects of `scheme` in place of its own. Its fills stay. */
export function withEffects(formats: XmlElement | undefined, scheme: EffectScheme): XmlElement {
	const usual = effectFormats(scheme);
	if (formats === undefined) return usual;
	return withElements(withAttribute(formats, "name", scheme), {
		order: FORMAT_LISTS,
		replaced: EFFECT_LISTS,
		added: childElements(usual).filter(({ name }) => EFFECT_LISTS.includes(name)),
	});
}

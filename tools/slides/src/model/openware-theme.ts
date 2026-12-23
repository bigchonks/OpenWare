import type { SCHEME_COLOURS } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

const DRAWING_NAMESPACE = "http://schemas.openxmlformats.org/drawingml/2006/main";

/** The default theme's colours, in the order a:clrScheme holds them. */
const COLOURS: Readonly<Record<keyof typeof SCHEME_COLOURS, string>> = {
	dk1: "111827",
	lt1: "FFFFFF",
	dk2: "1E293B",
	lt2: "F1F5F9",
	accent1: "2563EB",
	accent2: "EA580C",
	accent3: "16A34A",
	accent4: "CA8A04",
	accent5: "9333EA",
	accent6: "0891B2",
	hlink: "2563EB",
	folHlink: "7C3AED",
};

const PASSED = element("a:schemeClr", { val: "phClr" });
const SOLID = element("a:solidFill", {}, [PASSED]);

function fonts(name: string): XmlElement {
	return element(name, {}, [
		element("a:latin", { typeface: "Inter" }),
		element("a:ea", { typeface: "" }),
		element("a:cs", { typeface: "" }),
	]);
}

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

/** The Flat formats: lines of 0.5, 1 and 1.5 pt, no effects, and solid, linear and radial fills. */
function flatFormats(): XmlElement {
	const linear = gradient(element("a:lin", { ang: 5_400_000, scaled: 0 }));
	const centre = { l: 50_000, t: 50_000, r: 50_000, b: 50_000 };
	const radial = gradient(element("a:path", { path: "circle" }, [element("a:fillToRect", centre)]));
	const noEffect = element("a:effectStyle", {}, [element("a:effectLst")]);
	return element("a:fmtScheme", { name: "Flat" }, [
		element("a:fillStyleLst", {}, [SOLID, linear, linear]),
		element("a:lnStyleLst", {}, [line(6350), line(12_700), line(19_050)]),
		element("a:effectStyleLst", {}, [noEffect, noEffect, noEffect]),
		element("a:bgFillStyleLst", {}, [SOLID, linear, radial]),
	]);
}

/** The root of the theme part of the Openware theme, which a new presentation has. */
export function openwareTheme(): XmlElement {
	const name = "Openware";
	const colours = Object.entries(COLOURS).map(([key, val]) =>
		element(`a:${key}`, {}, [element("a:srgbClr", { val })]),
	);
	return element("a:theme", { "xmlns:a": DRAWING_NAMESPACE, name }, [
		element("a:themeElements", {}, [
			element("a:clrScheme", { name }, colours),
			element("a:fontScheme", { name }, [fonts("a:majorFont"), fonts("a:minorFont")]),
			flatFormats(),
		]),
		element("a:objectDefaults"),
		element("a:extraClrSchemeLst"),
	]);
}

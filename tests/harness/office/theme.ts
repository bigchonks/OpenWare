import { colourIn } from "./drawing.ts";
import { HEAD, NS, type OoxmlPackage, Package, tag } from "./package.ts";
import { find, type XmlElement } from "./xml.ts";

// Office themes: the ones the tests' files are made in, written as a theme part or a .thmx file,
// and a saved theme part read back.

export interface ThemeColours {
	readonly dark1: string;
	readonly light1: string;
	readonly dark2: string;
	readonly light2: string;
	readonly accent1: string;
	readonly accent2: string;
	readonly accent3: string;
	readonly accent4: string;
	readonly accent5: string;
	readonly accent6: string;
	readonly hyperlink: string;
	readonly followedHyperlink: string;
}

/** A theme: its name, twelve colours as #RRGGBB, and heading and body fonts. Its effects are always Flat. */
export interface Theme {
	readonly name: string;
	readonly colours: ThemeColours;
	readonly heading: string;
	readonly body: string;
}

/** The scheme names of the twelve theme colours, in the order a:clrScheme holds them. */
const SCHEME: readonly [string, keyof ThemeColours][] = [
	["dk1", "dark1"],
	["lt1", "light1"],
	["dk2", "dark2"],
	["lt2", "light2"],
	["accent1", "accent1"],
	["accent2", "accent2"],
	["accent3", "accent3"],
	["accent4", "accent4"],
	["accent5", "accent5"],
	["accent6", "accent6"],
	["hlink", "hyperlink"],
	["folHlink", "followedHyperlink"],
];

function theme(name: string, hexes: string, heading: string, body = heading): Theme {
	const values = hexes.split(" ");
	const colours = Object.fromEntries(SCHEME.map(([, key], index) => [key, `#${values[index]}`]));
	return { name, colours: colours as unknown as ThemeColours, heading, body };
}

/** The default theme, as the spec's Design > Themes > Openware gives it. */
export const OPENWARE = theme(
	"Openware",
	"111827 FFFFFF 1E293B F1F5F9 2563EB EA580C 16A34A CA8A04 9333EA 0891B2 2563EB 7C3AED",
	"Inter",
);
/** Design > Themes > Harbor. */
export const HARBOR = theme(
	"Harbor",
	"0B1F33 FFFFFF 12395B E6EEF5 1D4E89 00A6A6 F2A541 E4572E 76B041 5C4D7D 1D4E89 5C4D7D",
	"Source Serif 4",
	"Source Sans 3",
);
/** theme.thmx's theme, which no built-in theme is. */
export const TEAL = theme(
	"Teal",
	"111827 FFFFFF 134E4A F0FDFA 0F766E 0891B2 65A30D CA8A04 7C3AED E11D48 0F766E 115E59",
	"Merriweather",
	"Lato",
);

const PLACEHOLDER = '<a:schemeClr val="phClr"/>';
const gradient = (path: string) =>
	tag(
		"a:gradFill",
		{ rotWithShape: 1 },
		tag(
			"a:gsLst",
			{},
			tag("a:gs", { pos: 0 }, tag("a:schemeClr", { val: "phClr" }, tag("a:tint", { val: 67000 }))),
			tag(
				"a:gs",
				{ pos: 100000 },
				tag("a:schemeClr", { val: "phClr" }, tag("a:shade", { val: 78000 })),
			),
		),
		path,
	);
const LINEAR = gradient(tag("a:lin", { ang: 5400000, scaled: 0 }));
const RADIAL = gradient(
	tag(
		"a:path",
		{ path: "circle" },
		tag("a:fillToRect", { l: 50000, t: 50000, r: 50000, b: 50000 }),
	),
);
const line = (width: number) =>
	tag(
		"a:ln",
		{ w: width, cap: "flat", cmpd: "sng", algn: "ctr" },
		tag("a:solidFill", {}, PLACEHOLDER),
		tag("a:prstDash", { val: "solid" }),
		tag("a:miter", { lim: 800000 }),
	);

/** The Flat effect scheme: lines 0.5, 1 and 1.5 pt and no effects; background fills solid, linear and radial. */
const FLAT = tag(
	"a:fmtScheme",
	{ name: "Flat" },
	tag("a:fillStyleLst", {}, tag("a:solidFill", {}, PLACEHOLDER), LINEAR, LINEAR),
	tag("a:lnStyleLst", {}, line(6350), line(12700), line(19050)),
	tag(
		"a:effectStyleLst",
		{},
		...[1, 2, 3].map(() => "<a:effectStyle><a:effectLst/></a:effectStyle>"),
	),
	tag("a:bgFillStyleLst", {}, tag("a:solidFill", {}, PLACEHOLDER), LINEAR, RADIAL),
);

const fonts = (name: string, typeface: string) =>
	tag(
		name,
		{},
		tag("a:latin", { typeface }),
		tag("a:ea", { typeface: "" }),
		tag("a:cs", { typeface: "" }),
	);

/** A theme part. */
export function themeXml(theme: Theme): string {
	const colours = SCHEME.map(([scheme, key]) =>
		tag(`a:${scheme}`, {}, tag("a:srgbClr", { val: theme.colours[key].slice(1).toUpperCase() })),
	);
	return (
		HEAD +
		tag(
			"a:theme",
			{ "xmlns:a": NS.a, name: theme.name },
			tag(
				"a:themeElements",
				{},
				tag("a:clrScheme", { name: theme.name }, ...colours),
				tag(
					"a:fontScheme",
					{ name: theme.name },
					fonts("a:majorFont", theme.heading),
					fonts("a:minorFont", theme.body),
				),
				FLAT,
			),
			"<a:objectDefaults/><a:extraClrSchemeLst/>",
		)
	);
}

/** An Office theme file (.thmx) holding `theme` alone, as a theme saved without its slide master is. */
export function themeFile(theme: Theme): Uint8Array {
	const pack = new Package();
	pack.add(
		"theme/theme/themeManager.xml",
		"application/vnd.openxmlformats-officedocument.themeManager+xml",
		`${HEAD}<a:themeManager xmlns:a="${NS.a}"/>`,
	);
	pack.add(
		"theme/theme/theme1.xml",
		"application/vnd.openxmlformats-officedocument.theme+xml",
		themeXml(theme),
	);
	pack.relate("", "officeDocument", "theme/theme/themeManager.xml");
	pack.relate("theme/theme/themeManager.xml", "theme", "theme/theme/theme1.xml");
	return pack.bytes();
}

// Reading

export interface OfficeTheme {
	readonly path: string;
	readonly name: string;
	/** Each scheme colour by its element's name, dk1, lt1, dk2, lt2, accent1 to accent6, hlink and folHlink, as RRGGBB. */
	readonly colours: Readonly<Record<string, string>>;
	/** The scheme's name, a:clrScheme's. */
	readonly colourScheme: string;
	/** The major (heading) and minor (body) fonts' latin typefaces, and the font scheme's name. */
	readonly fonts: { readonly major: string; readonly minor: string; readonly scheme: string };
	/** a:fmtScheme's name, such as Flat. */
	readonly effects: string;
	readonly xml: XmlElement;
}

/** A theme part, of a presentation or of a .thmx file. */
export function readTheme(pack: OoxmlPackage, path: string): OfficeTheme {
	const root = pack.xml(path);
	const scheme = find(root, "a:themeElements/a:clrScheme");
	const fonts = find(root, "a:themeElements/a:fontScheme");
	const colours = Object.fromEntries(
		(scheme?.children ?? []).map((child) => [
			child.name.replace(/^a:/, ""),
			colourIn(child)?.value ?? "",
		]),
	);
	return {
		path,
		name: root.attributes.name ?? "",
		colours,
		colourScheme: scheme?.attributes.name ?? "",
		fonts: {
			major: find(fonts, "a:majorFont/a:latin")?.attributes.typeface ?? "",
			minor: find(fonts, "a:minorFont/a:latin")?.attributes.typeface ?? "",
			scheme: fonts?.attributes.name ?? "",
		},
		effects: find(root, "a:themeElements/a:fmtScheme")?.attributes.name ?? "",
		xml: root,
	};
}

import { expect } from "vitest";
import type {
	SlideObject,
	SlidesThemeColours,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type DeckSpec,
	descendants,
	find,
	findAll,
	numberAt,
	type OoxmlPackage,
	objectNamed,
	type Pptx,
	type PptxSlide,
	type random,
	type Slides,
	slideAt,
	word,
	type XmlElement,
} from "./support.ts";

// What the tests of part F (themes, masters, views, notes and zoom, slides.themes to
// slides.greyscale) share beyond support.ts: the twelve built-in themes as Design > Themes defines
// them, the bundled fonts, seeded colours and themes, and the saved backgrounds, view properties
// and pictures read as the criteria name them.

type Values = ReturnType<typeof random>;

/** A built-in theme as the notes of its item in Design > Themes give it. */
export interface BuiltInTheme {
	readonly name: string;
	/** The twelve colours as #RRGGBB, named as the state names them. */
	readonly colours: SlidesThemeColours;
	readonly heading: string;
	readonly body: string;
	/** Its effect scheme, as Design > Effects names it. */
	readonly effects: string;
}

const KEYS = [
	"dark1",
	"light1",
	"dark2",
	"light2",
	"accent1",
	"accent2",
	"accent3",
	"accent4",
	"accent5",
	"accent6",
	"hyperlink",
	"followedHyperlink",
] as const;

/** The scheme names of the twelve colours, in KEYS' order, as a:clrScheme names them. */
const SCHEME = [
	"dk1",
	"lt1",
	"dk2",
	"lt2",
	"accent1",
	"accent2",
	"accent3",
	"accent4",
	"accent5",
	"accent6",
	"hlink",
	"folHlink",
] as const;

function colours(hexes: string): SlidesThemeColours {
	const values = hexes.split(" ");
	return Object.fromEntries(
		KEYS.map((key, index) => [key, `#${values[index]}`]),
	) as unknown as SlidesThemeColours;
}

function theme(
	name: string,
	hexes: string,
	fonts: readonly [string, string],
	effects: string,
): BuiltInTheme {
	return { name, colours: colours(hexes), heading: fonts[0], body: fonts[1], effects };
}

/** The twelve built-in themes in Design > Themes' order. */
export const THEMES: readonly BuiltInTheme[] = [
	theme(
		"Openware",
		"111827 FFFFFF 1E293B F1F5F9 2563EB EA580C 16A34A CA8A04 9333EA 0891B2 2563EB 7C3AED",
		["Inter", "Inter"],
		"Flat",
	),
	theme(
		"Slate",
		"0F172A F8FAFC 334155 CBD5E1 475569 0284C7 D97706 059669 DC2626 7C3AED 0284C7 6D28D9",
		["Montserrat", "Open Sans"],
		"Subtle Shadow",
	),
	theme(
		"Harbor",
		"0B1F33 FFFFFF 12395B E6EEF5 1D4E89 00A6A6 F2A541 E4572E 76B041 5C4D7D 1D4E89 5C4D7D",
		["Source Serif 4", "Source Sans 3"],
		"Flat",
	),
	theme(
		"Meadow",
		"1B2E1F FFFFFF 2F4F2F EEF5E9 4D7C0F 65A30D CA8A04 B45309 15803D 0369A1 0369A1 6B21A8",
		["Noto Serif", "Noto Sans"],
		"Subtle Shadow",
	),
	theme(
		"Ember",
		"1C1917 FFFBF5 7C2D12 FDE7D6 EA580C DC2626 F59E0B B91C1C A16207 78350F C2410C 9A3412",
		["Playfair Display", "Source Sans 3"],
		"Raised",
	),
	theme(
		"Paper",
		"000000 FFFFFF 3F4A5A ECEAE6 3B6FB6 E07B39 9E9E9E F2B705 4E9AD1 6AA84F 1155CC 7B4F9E",
		["Caladea", "Carlito"],
		"Flat",
	),
	theme(
		"Night",
		"0B1120 F8FAFC 1E293B CBD5E1 38BDF8 F472B6 A3E635 FACC15 FB923C C084FC 38BDF8 C084FC",
		["Roboto", "Roboto"],
		"Glow",
	),
	theme(
		"Studio",
		"18181B FFFFFF 3F3F46 F4F4F5 E11D48 52525B F97316 0EA5E9 84CC16 A855F7 E11D48 9F1239",
		["Playfair Display", "Lato"],
		"Bold Lines",
	),
	theme(
		"Mosaic",
		"1F2937 FFFFFF 374151 FEF3C7 DB2777 F59E0B 10B981 3B82F6 8B5CF6 EF4444 3B82F6 8B5CF6",
		["Montserrat", "Roboto"],
		"Reflection",
	),
	theme(
		"Atlas",
		"1A1A1A FFFFFF 2C3E50 ECF0F1 2C7BB6 D7191C FDAE61 1A9641 ABD9E9 A6611A 2C7BB6 8E44AD",
		["Liberation Serif", "Liberation Sans"],
		"Subtle Shadow",
	),
	theme(
		"Bloom",
		"3B0A2A FFFFFF 6B2150 FCE7F3 C026D3 F472B6 8B5CF6 F59E0B 10B981 0EA5E9 A21CAF 6B21A8",
		["Merriweather", "Open Sans"],
		"Glow",
	),
	theme(
		"Prism",
		"111111 FFFFFF 312E81 EEF2FF 4F46E5 06B6D4 22C55E EAB308 F97316 EC4899 4F46E5 7E22CE",
		["Open Sans", "Open Sans"],
		"Raised",
	),
];

/** The built-in theme named `name`; throws when there is none. */
export function builtIn(name: string): BuiltInTheme {
	const found = THEMES.find((each) => each.name === name);
	if (found === undefined) throw new Error(`There is no built-in theme named ${name}`);
	return found;
}

/** One of the built-in themes other than those named. */
export function otherTheme(values: Values, ...not: string[]): BuiltInTheme {
	return values.pick(THEMES.filter((each) => !not.includes(each.name)));
}

/** A theme's colours as a saved a:clrScheme holds them: dk1 to folHlink as RRGGBB. */
export function schemeOf(colours: SlidesThemeColours): Record<string, string> {
	return Object.fromEntries(
		SCHEME.map((name, index) => [name, colours[KEYS[index] ?? "dark1"].slice(1)]),
	);
}

/** The six accents in order. */
export function accents(colours: SlidesThemeColours): string[] {
	return [
		colours.accent1,
		colours.accent2,
		colours.accent3,
		colours.accent4,
		colours.accent5,
		colours.accent6,
	];
}

/** The fonts the tool bundles, as the Font box lists them. */
export const FONTS = [
	"Inter",
	"Lato",
	"Merriweather",
	"Montserrat",
	"Noto Sans",
	"Noto Serif",
	"Open Sans",
	"Playfair Display",
	"Roboto",
	"Roboto Mono",
	"Source Sans 3",
	"Source Serif 4",
	"Carlito",
	"Caladea",
	"Liberation Sans",
	"Liberation Serif",
	"Liberation Mono",
] as const;

/** A colour as #RRGGBB in upper case, drawn from `values`. */
export function hex(values: Values): string {
	return `#${values.int(0, 0xffffff).toString(16).toUpperCase().padStart(6, "0")}`;
}

/** A theme no editor knows: a made-up name, twelve drawn colours and two bundled fonts, for writePptx. */
export function madeTheme(
	values: Values,
	taken: readonly string[] = [],
): NonNullable<DeckSpec["theme"]> {
	const [heading = "Lato", body = "Merriweather"] = values.shuffle(
		FONTS.filter((font) => font !== "Inter"),
	);
	const drawn = Object.fromEntries(
		KEYS.map((key) => [key, hex(values)]),
	) as unknown as SlidesThemeColours;
	return { name: word(values, taken), colours: drawn, heading, body };
}

// The state

/** The fonts of an object's runs, each once, in order. */
export function runFonts(object: SlideObject): string[] {
	const fonts = (object.text?.paragraphs ?? []).flatMap((paragraph) =>
		paragraph.runs.map((run) => run.font),
	);
	return [...new Set(fonts)];
}

/** The colours of an object's runs as drawn, each once, in order. */
export function runColours(object: SlideObject): string[] {
	const hexes = (object.text?.paragraphs ?? []).flatMap((paragraph) =>
		paragraph.runs.map((run) => run.colour.hex),
	);
	return [...new Set(hexes)];
}

/** The colour an object's fill shows, as #RRGGBB, or undefined for a fill that is no colour. */
export function fillOf(tool: Slides, name: string, position: number): string | undefined {
	return objectNamed(tool, name, position).fill.colour?.hex;
}

/** The colour each slide's background shows, in order; undefined for one that is no colour. */
export function backgrounds(tool: Slides): (string | undefined)[] {
	return tool.state().slides.map((slide) => slide.background.colour?.hex);
}

/** The slide master of the slide at `position`. */
export function masterOf(tool: Slides, position: number) {
	const master = tool.state().presentation.masters[slideAt(tool, position).master - 1];
	if (master === undefined) throw new Error(`Slide ${position}'s slide master is missing`);
	return master;
}

// Saved files

/** The saved slide at `position`, from 1; throws when there is none. */
export function savedSlide(pptx: Pptx, position: number): PptxSlide {
	const slide = pptx.slides[position - 1];
	if (slide === undefined) {
		throw new Error(`The saved file has no slide ${position}; it has ${pptx.slides.length}`);
	}
	return slide;
}

/** The saved slide master at `position`, from 1; throws when there is none. */
export function savedMaster(pptx: Pptx, position: number): Pptx["masters"][number] {
	const master = pptx.masters[position - 1];
	if (master === undefined) {
		throw new Error(
			`The saved file has no slide master ${position}; it has ${pptx.masters.length}`,
		);
	}
	return master;
}

/** A slide's own background, its p:bg, or undefined when it has none. */
export function ownBackground(
	slide: PptxSlide | { readonly xml: XmlElement },
): XmlElement | undefined {
	return find(slide.xml, "p:cSld/p:bg");
}

/** The fill of a background's p:bgPr, such as its a:solidFill, by element name; undefined when it has none of that kind. */
export function backgroundFill(
	background: XmlElement | undefined,
	kind: string,
): XmlElement | undefined {
	return find(background, `p:bgPr/${kind}`);
}

/** The value of the a:srgbClr directly in `element`, such as FDE68A, or undefined. */
export function rgbIn(element: XmlElement | undefined): string | undefined {
	return find(element, "a:srgbClr")?.attributes.val?.toUpperCase();
}

/** The saved presentation's view properties, p:viewPr. */
export function viewProperties(pptx: Pptx): XmlElement {
	const path = pptx.related(pptx.main, "viewProps");
	if (path === undefined) throw new Error("The saved presentation has no view properties part");
	return pptx.xml(path);
}

/** The p:ph types of a part's shapes, such as hdr, sldImg and body, in order; obj for one with none. */
export function placeholderTypes(root: XmlElement): string[] {
	return descendants(find(root, "p:cSld/p:spTree"), "p:ph").map(
		(ph) => ph.attributes.type ?? "obj",
	);
}

/** The p:ph type of each placeholder name master.placeholder takes. */
export const PAGE_PLACEHOLDERS = {
	header: "hdr",
	date: "dt",
	footer: "ftr",
	"page-number": "sldNum",
	"slide-image": "sldImg",
	body: "body",
} as const;

/** The pixel size a PNG, JPEG or GIF picture records in its header. */
export function pixelSize(bytes: Uint8Array): { width: number; height: number } {
	const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (bytes[0] === 0x89 && bytes[1] === 0x50) {
		return { width: data.getUint32(16), height: data.getUint32(20) };
	}
	if (bytes[0] === 0x47 && bytes[1] === 0x49) {
		return { width: data.getUint16(6, true), height: data.getUint16(8, true) };
	}
	return jpegSize(bytes, data);
}

function jpegSize(bytes: Uint8Array, data: DataView): { width: number; height: number } {
	let at = 2;
	while (at + 9 < bytes.length) {
		const marker = bytes[at + 1] ?? 0;
		const sof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
		if (bytes[at] === 0xff && sof) {
			return { width: data.getUint16(at + 7), height: data.getUint16(at + 5) };
		}
		at += 2 + data.getUint16(at + 2);
	}
	throw new Error("The picture is not a PNG, JPEG or GIF file the tests can read");
}

/** The pixel size of the picture an a:blipFill in part `path` shows. */
export function blipSize(
	pack: OoxmlPackage,
	path: string,
	blipFill: XmlElement | undefined,
): { width: number; height: number } {
	const id = find(blipFill, "a:blip")?.attributes["r:embed"] ?? "";
	const target = pack.relationships(path).find((each) => each.id === id)?.target;
	if (target === undefined) throw new Error(`${path}'s a:blipFill embeds no picture`);
	return pixelSize(pack.bytes(target));
}

/** Expects a saved slide or master's background to be a p:bgRef of `index` on the scheme colour `scheme`. */
export function expectBackgroundRef(
	background: XmlElement | undefined,
	index: number,
	scheme: string,
): void {
	const reference = find(background, "p:bgRef");
	expect(numberAt(reference, "idx"), "p:bgRef idx").toBe(index);
	expect(find(reference, "a:schemeClr")?.attributes.val, "p:bgRef colour").toBe(scheme);
}

/** The slide master parts of a package, by content type. */
export function masterParts(pack: OoxmlPackage): string[] {
	return pack.paths.filter((path) => pack.contentType(path)?.endsWith("slideMaster+xml"));
}

/** The slide layout parts of a package, by content type. */
export function layoutParts(pack: OoxmlPackage): string[] {
	return pack.paths.filter((path) => pack.contentType(path)?.endsWith("slideLayout+xml"));
}

/** The layouts a slide master lists, p:sldLayoutIdLst's entries. */
export function layoutEntries(root: XmlElement): XmlElement[] {
	return findAll(root, "p:sldLayoutIdLst/p:sldLayoutId");
}

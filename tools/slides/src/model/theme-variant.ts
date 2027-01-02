import {
	childElements,
	element,
	findChild,
	replaceElement,
	withChildren,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** The variants that each theme has, as Design > Variants numbers them. The first is the theme itself. */
export const VARIANTS = [1, 2, 3, 4] as const;

export type Variant = (typeof VARIANTS)[number];

/** Which scheme colour each name such as bg1 stands for, as p:clrMap has it. */
type ColourMap = Readonly<Record<string, string>>;

const ACCENTS = ["a:accent1", "a:accent2", "a:accent3", "a:accent4", "a:accent5", "a:accent6"];

/** The extension of a theme that names the family it is of and which of its variants it is. */
const FAMILY_URI = "{05A4C25C-085E-4340-85A3-A5531E510DB2}";
const FAMILY_NAMESPACE = "http://schemas.microsoft.com/office/thememl/2012/main";
const FAMILY_ID = "{3E1B7C52-6A0D-4F39-9B84-D25C7F1E6A08}";
const VARIANT_IDS: Readonly<Record<Variant, string>> = {
	1: "{8D4F2A61-93C7-4E1B-A5D0-6B7E19F3C201}",
	2: "{8D4F2A61-93C7-4E1B-A5D0-6B7E19F3C202}",
	3: "{8D4F2A61-93C7-4E1B-A5D0-6B7E19F3C203}",
	4: "{8D4F2A61-93C7-4E1B-A5D0-6B7E19F3C204}",
};

/** The order of a theme's children, as far as the last of them. */
export const THEME_ORDER = [
	"a:themeElements",
	"a:objectDefaults",
	"a:extraClrSchemeLst",
	"a:custClrLst",
	"a:extLst",
];

/** Whether a variant has the theme's dark and light colours swapped. */
function isSwapped(variant: Variant): boolean {
	return variant === 2 || variant === 4;
}

/** Whether a variant has the theme's accents moved along one place. */
function isShifted(variant: Variant): boolean {
	return variant === 3 || variant === 4;
}

/** The variant that a theme part is. One that does not tell is the theme itself. */
export function themeVariant(root: XmlElement): Variant {
	const family = childElements(findChild(root, "a:extLst"))
		.map((extension) => findChild(extension, "thm15:themeFamily"))
		.find((each) => each?.attributes.id === FAMILY_ID);
	return VARIANTS.find((each) => VARIANT_IDS[each] === family?.attributes.vid) ?? 1;
}

/** A colour scheme whose accents each take the colour of the one `steps` places after them, the first following the last. */
function withMovedAccents(scheme: XmlElement, steps: 1 | -1): XmlElement {
	const children = childElements(scheme).map((colour) => {
		const place = ACCENTS.indexOf(colour.name);
		if (place === -1) return colour;
		const source = findChild(scheme, ACCENTS.at((place + steps) % ACCENTS.length) ?? "");
		return source === undefined ? colour : withChildren(colour, source.children);
	});
	return withChildren(scheme, children);
}

/** A theme part that tells it is `variant`. */
function markedAs(root: XmlElement, variant: Variant): XmlElement {
	const known = childElements(findChild(root, "a:extLst"));
	const others = known.filter((each) => each.attributes.uri !== FAMILY_URI);
	const family = element("thm15:themeFamily", {
		"xmlns:thm15": FAMILY_NAMESPACE,
		name: root.attributes.name ?? "",
		id: FAMILY_ID,
		vid: VARIANT_IDS[variant],
	});
	const own = element("a:ext", { uri: FAMILY_URI }, [family]);
	return withElements(root, {
		order: THEME_ORDER,
		replaced: ["a:extLst"],
		added: [element("a:extLst", {}, [...others, own])],
	});
}

/** A theme part made `variant` of its theme, whichever one it is now. The colour map tells dark from light, not the theme. */
export function inVariant(root: XmlElement, variant: Variant): XmlElement {
	const before = themeVariant(root);
	if (before === variant) return root;
	const marked = markedAs(root, variant);
	const scheme = findChild(marked, "a:themeElements/a:clrScheme");
	if (scheme === undefined || isShifted(before) === isShifted(variant)) return marked;
	const moved = withMovedAccents(scheme, isShifted(variant) ? 1 : -1);
	return replaceElement(marked, scheme, moved);
}

/** A theme part told to be the variant that differs from its own only in having no accents moved, as one that is given new colours is. */
export function withAccentsInPlace(root: XmlElement): XmlElement {
	const variant = themeVariant(root);
	if (!isShifted(variant)) return root;
	return markedAs(root, isSwapped(variant) ? 2 : 1);
}

/** The colour map of a master whose dark and light colours have changed places. */
export function swappedMap(map: ColourMap): ColourMap {
	const { bg1 = "lt1", tx1 = "dk1", bg2 = "lt2", tx2 = "dk2" } = map;
	return { ...map, bg1: tx1, tx1: bg1, bg2: tx2, tx2: bg2 };
}

/** The colour map that a master of the variant `before` has as the variant `after`. */
export function variantMap(map: ColourMap, before: Variant, after: Variant): ColourMap {
	return isSwapped(before) === isSwapped(after) ? map : swappedMap(map);
}

import { copyPart } from "./copy-parts.ts";
import {
	findPart,
	type OfficePackage,
	type Relationship,
	readPart,
	relatedPart,
	relateParts,
	relationshipsOf,
	withPart,
	withRelatedPart,
} from "./package.ts";
import { type Master, mainPart, readPresentation } from "./presentation.ts";
import { randomNumber } from "./random-number.ts";
import { withoutLinks, withoutUnusedParts } from "./remove-slides.ts";
import { inVariant, themeVariant, type Variant, variantMap } from "./theme-variant.ts";
import {
	booleanAttribute,
	childElements,
	element,
	findChild,
	numberAttribute,
	replaceElement,
	withElements,
} from "./xml.ts";

/** The ids that slide masters and layouts may have. No two of a presentation's have the same one. */
const IDS = { least: 2 ** 31, most: 2 ** 32 - 1 };

/** How the part that lists slide masters or layouts does it: the list, its entries, and the parent's children as far as the list. */
const LISTS = {
	slideMaster: {
		list: "p:sldMasterIdLst",
		entry: "p:sldMasterId",
		order: ["p:sldMasterIdLst"],
	},
	slideLayout: {
		list: "p:sldLayoutIdLst",
		entry: "p:sldLayoutId",
		order: ["p:cSld", "p:clrMap", "p:sldLayoutIdLst"],
	},
} as const;

function targetsOf(pack: OfficePackage, path: string, kind: Relationship["kind"]): string[] {
	return relationshipsOf(pack, path)
		.filter((each) => each.kind === kind)
		.map((each) => each.target);
}

/** An id that no slide master or layout has. */
function freeId(pack: OfficePackage): number {
	const main = mainPart(pack);
	const lists = [
		findChild(readPart(pack, main), LISTS.slideMaster.list),
		...targetsOf(pack, main, "slideMaster").map((path) =>
			findChild(findPart(pack, path), LISTS.slideLayout.list),
		),
	];
	const used = new Set(lists.flatMap(childElements).map((each) => numberAttribute(each, "id", 0)));
	return randomNumber(IDS, (number) => used.has(number));
}

/** Relates the part at `owner` to a slide master or layout and lists it there, last. */
function listPart(
	start: OfficePackage,
	owner: string,
	{ kind, target }: { readonly kind: keyof typeof LISTS; readonly target: string },
): OfficePackage {
	const { list, entry, order } = LISTS[kind];
	const { pack, id } = relateParts(start, owner, kind, target);
	const root = readPart(pack, owner);
	const added = element(entry, { id: freeId(start), "r:id": id });
	const listed = element(list, {}, [...childElements(findChild(root, list)), added]);
	return withPart(pack, owner, withElements(root, { order, replaced: [list], added: [listed] }));
}

/** Lists the slide master at `path`, new to the package, as the last of the presentation's. */
export function listMaster(pack: OfficePackage, path: string): OfficePackage {
	return listPart(pack, mainPart(pack), { kind: "slideMaster", target: path });
}

/** Lists the layout at `path`, new to the package, as the last of the slide master's at `master`. */
export function listLayout(pack: OfficePackage, master: string, path: string): OfficePackage {
	return listPart(pack, master, { kind: "slideLayout", target: path });
}

/** Adds a copy of the layout at `path` of the slide master `from` to the slide master `to`. Gives the copy's path too. */
export function copyLayout(
	start: OfficePackage,
	path: string,
	{ from, to }: { readonly from: string; readonly to: string },
): { pack: OfficePackage; path: string } {
	const origin = { pack: start, isSame: true };
	const copied = copyPart(start, origin, path, new Map([[from, to]]));
	return { pack: listLayout(copied.pack, to, copied.path), path: copied.path };
}

/** A slide master new to the presentation, and which of its layouts stand for those of others, by their paths. */
export interface NewMaster {
	readonly path: string;
	readonly layouts: ReadonlyMap<string, string>;
}

/** Adds a copy of the slide master at `source` with its theme and layouts. */
export function copyMaster(
	start: OfficePackage,
	source: string,
): NewMaster & { readonly pack: OfficePackage } {
	const own = targetsOf(start, source, "slideLayout");
	const { pack: copied, path } = copyPart(start, { pack: start, isSame: true }, source);
	let pack = listMaster(withoutLinks(copied, path, new Set(own)), path);
	const layouts = new Map<string, string>();
	for (const layout of own) {
		const copy = copyLayout(pack, layout, { from: source, to: path });
		pack = copy.pack;
		layouts.set(layout, copy.path);
	}
	return { pack, path, layouts };
}

/** The package with the slide master at `path` in another variant of its theme, or the same package when it is in that one. */
export function withVariant(pack: OfficePackage, path: string, variant: Variant): OfficePackage {
	const themePath = relatedPart(pack, path, "theme") ?? "";
	const theme = readPart(pack, themePath);
	const before = themeVariant(theme);
	if (before === variant) return pack;
	const root = readPart(pack, path);
	const map = findChild(root, "p:clrMap");
	const changed = withPart(pack, themePath, inVariant(theme, variant));
	if (map === undefined) return changed;
	const mapped = element("p:clrMap", variantMap(map.attributes, before, variant), map.children);
	return withPart(changed, path, replaceElement(root, map, mapped));
}

function isPreserved({ root }: Master): boolean {
	return booleanAttribute(root, "preserve") ?? false;
}

/** The package without those of the slide masters at `paths` that no slide uses and that are not preserved. */
export function withoutUnusedMasters(
	start: OfficePackage,
	paths: ReadonlySet<string>,
): OfficePackage {
	const { masters, slides } = readPresentation(start);
	const used = new Set(slides.map((slide) => slide.master));
	const unused = masters.filter(
		(master) => paths.has(master.path) && !used.has(master) && !isPreserved(master),
	);
	if (unused.length === 0) return start;
	const main = mainPart(start);
	const pack = withoutLinks(start, main, new Set(unused.map(({ path }) => path)));
	// The presentation has a theme of its own, which is that of its first slide master.
	const [first] = readPresentation(pack).masters;
	const theme = relatedPart(pack, first?.path ?? "", "theme");
	const themed =
		theme === undefined ? pack : withRelatedPart(pack, main, { kind: "theme", target: theme });
	return withoutUnusedParts(themed, start);
}

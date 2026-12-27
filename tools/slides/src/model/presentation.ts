import type { DrawingContext } from "./colour.ts";
import { type Effect, effectsOf } from "./effects.ts";
import { type DrawnFill, NO_FILL, readBackground } from "./fill.ts";
import { type NotesPage, notesBody, readNotesPage } from "./notes-page.ts";
import { type DrawnObject, readObjects, type Sheet } from "./objects.ts";
import {
	findPart,
	imagesOf,
	type OfficePackage,
	readPart,
	relatedPart,
	relationshipsOf,
	relationshipsPath,
} from "./package.ts";
import { readOnce } from "./read-once.ts";
import { readSections, type Section } from "./sections.ts";
import { isFooterType, shownFooters } from "./shown-footers.ts";
import { showsNumber } from "./shows-number.ts";
import { plainText } from "./text.ts";
import { readTheme, type Theme } from "./theme.ts";
import { readTransition, type SlideTransition } from "./transition.ts";
import { pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** A slide layout, or the slide master itself, with its objects back to front. */
interface Pattern {
	/** The path of its part. */
	readonly path: string;
	readonly root: XmlElement;
	readonly objects: readonly DrawnObject[];
	/** The background it has of its own, or undefined for a layout that shows its master's. */
	readonly background: DrawnFill | undefined;
}

export interface Layout extends Pattern {
	/** As the Layout menu lists it, such as Title Only. */
	readonly name: string;
	/** Its kind as p:sldLayout's type names it, such as title for Title Slide; empty for a layout of its own kind. */
	readonly type: string;
}

export interface Master extends Pattern {
	readonly theme: Theme;
	readonly layouts: readonly Layout[];
}

/** A slide as the state tells it, with what drawing it takes. */
export interface DrawnSlide {
	/** The path of its part, which no other slide has. */
	readonly path: string;
	readonly master: Master;
	readonly layout: Layout;
	readonly hidden: boolean;
	/** Its title's text on one line, or empty when it has none. */
	readonly title: string;
	/** Its speaker notes, paragraphs joined by "\n". */
	readonly notes: string;
	/** Its notes page, or null while it has none. */
	readonly notesPage: NotesPage | null;
	readonly objects: readonly DrawnObject[];
	/** The master's and layout's objects that it shows behind its own. */
	readonly behind: readonly DrawnObject[];
	readonly background: DrawnFill;
	/** What its colours are read against. */
	readonly colours: DrawingContext;
	/** The effects of its animation, in the order they play. */
	readonly effects: readonly Effect[];
	/** The transition into it, and when the show goes on from it. */
	readonly transition: SlideTransition;
}

interface Size {
	readonly width: number;
	readonly height: number;
}

/** The open presentation, read from its package. */
export interface Presentation {
	readonly size: Size;
	/** What the file calls the size, such as screen4x3, if it has a name for it. */
	readonly sizeType: string | undefined;
	/** The number that the first slide shows, from which the others count. */
	readonly firstNumber: number;
	/** The size of its notes pages. */
	readonly notesSize: Size;
	readonly masters: readonly Master[];
	readonly slides: readonly DrawnSlide[];
	/** Its sections in order, or none. */
	readonly sections: readonly Section[];
}

/** The colour map of a master that has none. */
const NO_MAP: Readonly<Record<string, string>> = {};
/** The width and height in EMU of slides and of notes pages that a file gives no size. */
const SLIDE_SIZE = [12_192_000, 6_858_000] as const;
const NOTES_SIZE = [6_858_000, 9_144_000] as const;

/** The path of the presentation's main part. */
export function mainPart(pack: OfficePackage): string {
	const path = relatedPart(pack, "", "officeDocument");
	if (path === undefined) throw new Error("The package has no main part");
	return path;
}

/** The parts that a list of the element `parent` names by relationship, in its order. */
function listedParts(
	pack: OfficePackage,
	{ path, list }: { path: string; list: XmlElement | undefined },
): string[] {
	const targets = new Map(relationshipsOf(pack, path).map((each) => [each.id, each.target]));
	return childElements(list).flatMap((each) => {
		const target = targets.get(each.attributes["r:id"] ?? "");
		return target === undefined ? [] : [target];
	});
}

/** The paths of the slides, in order. */
function slidePaths(pack: OfficePackage): string[] {
	const path = mainPart(pack);
	const list = findChild(readPart(pack, path), "p:sldIdLst");
	return listedParts(pack, { path, list });
}

/** The colour map a layout or slide sets over its master's, if any. */
function overriddenMap(root: XmlElement): Readonly<Record<string, string>> | undefined {
	return findChild(root, "p:clrMapOvr/a:overrideClrMapping")?.attributes;
}

/** What the presentation as a whole gives its slides, layouts and masters. */
type Defaults = Pick<Sheet, "defaultStyle" | "tableStyles">;

function readLayout(pack: OfficePackage, path: string, master: Sheet): Layout {
	const root = readPart(pack, path);
	const { theme } = master.context;
	const from = [master.root, theme, master.defaultStyle, master.tableStyles];
	return readOnce({ path, root }, from, () => {
		const map = overriddenMap(root) ?? master.context.map;
		const context = { ...master.context, map, images: imagesOf(pack, path) };
		const sheet: Sheet = { ...master, root, master: master.root, context };
		return {
			path,
			root,
			name: findChild(root, "p:cSld")?.attributes.name ?? "",
			type: root.attributes.type ?? "",
			objects: readObjects(sheet),
			background: readBackground(root, context),
		};
	});
}

function readMaster(pack: OfficePackage, path: string, defaults: Defaults): Master {
	const root = readPart(pack, path);
	const theme = readTheme(readPart(pack, relatedPart(pack, path, "theme") ?? ""));
	const map = findChild(root, "p:clrMap")?.attributes ?? {};
	const sheet: Sheet = {
		root,
		layout: undefined,
		master: undefined,
		context: { theme, map, images: imagesOf(pack, path) },
		textStyles: findChild(root, "p:txStyles"),
		...defaults,
		number: 0,
	};
	const layouts = listedParts(pack, { path, list: findChild(root, "p:sldLayoutIdLst") }).map(
		(each) => readLayout(pack, each, sheet),
	);
	const { defaultStyle, tableStyles } = defaults;
	return readOnce({ path, root }, [theme, defaultStyle, tableStyles, ...layouts], () => ({
		path,
		root,
		theme,
		layouts,
		objects: readObjects(sheet),
		background: readBackground(root, sheet.context),
	}));
}

/** Whether a layout or slide shows the objects of what is behind it. */
function showsBehind(root: XmlElement): boolean {
	return booleanAttribute(root, "showMasterSp") ?? true;
}

/** The objects of a layout or master that slides show: those that are no placeholders. */
function ownObjects(pattern: Pattern): DrawnObject[] {
	return pattern.objects.filter((object) => object.placeholder === null);
}

/** A slide master, or a layout of it, as Slide Master view draws it: with all its placeholders, over what a layout shows of its master. */
export function drawnPattern(master: Master, layout: Layout | undefined): SlideDrawing {
	const isMaster = layout === undefined;
	const { objects, background } = layout ?? master;
	return {
		master,
		objects,
		behind: isMaster || !showsBehind(layout.root) ? [] : ownObjects(master),
		background: background ?? master.background ?? NO_FILL,
	};
}

/** The master's and layout's own objects that a slide with the layout has behind it. */
function objectsBehind(layout: Layout, master: Master): DrawnObject[] {
	const patterns = showsBehind(layout.root) ? [master, layout] : [layout];
	return patterns.flatMap(ownObjects);
}

/** The placeholders of a layout that its slides hold, each at the place it gives them. Its date, footer and slide number stay on it unless it is set to show them. */
export function slidePlaces(layout: Layout): DrawnObject[] {
	const shown = shownFooters(layout.root) ?? [];
	return layout.objects.filter(({ placeholder }) => {
		if (placeholder === null) return false;
		return !isFooterType(placeholder) || shown.includes(placeholder);
	});
}

/** What drawing a slide takes. */
export type SlideDrawing = Pick<DrawnSlide, "objects" | "behind" | "background"> & {
	readonly master: Pick<Master, "root" | "theme">;
};

/** A layout of `master` drawn as a slide, with the placeholders that a new slide gets. */
export function drawnLayout(layout: Layout, master: Master): SlideDrawing {
	return {
		master,
		objects: slidePlaces(layout),
		behind: objectsBehind(layout, master),
		background: layout.background ?? master.background ?? NO_FILL,
	};
}

/** The title placeholder among the objects of a slide, layout or master, if it has one. */
export function titleObject(objects: readonly DrawnObject[]): DrawnObject | undefined {
	return objects.find(({ placeholder }) => ["title", "ctrTitle"].includes(placeholder ?? ""));
}

function slideTitle(objects: readonly DrawnObject[]): string {
	return plainText(titleObject(objects)?.text ?? null)
		.replace(/\s+/g, " ")
		.trim();
}

interface SlidePlace {
	readonly path: string;
	/** The number that it shows. */
	readonly number: number;
	readonly masters: readonly Master[];
	readonly defaults: Defaults;
}

function readSlide(pack: OfficePackage, place: SlidePlace): DrawnSlide {
	const { path, masters, defaults } = place;
	const { defaultStyle, tableStyles } = defaults;
	const root = readPart(pack, path);
	const layoutPath = relatedPart(pack, path, "slideLayout");
	const master = masters.find((each) => each.layouts.some((layout) => layout.path === layoutPath));
	const layout = master?.layouts.find((each) => each.path === layoutPath);
	if (master === undefined || layout === undefined) {
		throw new Error(`The slide ${path} has no layout`);
	}
	const relationships = findPart(pack, relationshipsPath(path));
	const masterMap = findChild(master.root, "p:clrMap")?.attributes ?? NO_MAP;
	const notesPage = readNotesPage(pack, path, {
		number: place.number,
		defaultStyle,
		usual: { theme: master.theme, map: masterMap },
	});
	const number = showsNumber(root) ? place.number : 0;
	const from = [layout, master, relationships, notesPage, tableStyles, number];
	return readOnce({ path, root }, from, () => {
		const map = overriddenMap(root) ?? masterMap;
		const context = { theme: master.theme, map, images: imagesOf(pack, path) };
		const objects = readObjects({
			root,
			layout: layout.root,
			master: master.root,
			context,
			textStyles: findChild(master.root, "p:txStyles"),
			...defaults,
			number,
		});
		return {
			path,
			master,
			layout,
			hidden: booleanAttribute(root, "show") === false,
			title: slideTitle(objects),
			notes: plainText(notesBody(notesPage)?.text ?? null),
			notesPage,
			objects,
			behind: showsBehind(root) ? objectsBehind(layout, master) : [],
			background:
				readBackground(root, context) ?? layout.background ?? master.background ?? NO_FILL,
			colours: context,
			effects: effectsOf(root),
			transition: readTransition(root),
		};
	});
}

/** The size that p:sldSz or p:notesSz gives, in points, or `usual` in EMU where it gives none. */
function readSize(size: XmlElement | undefined, usual: readonly [number, number]): Size {
	return {
		width: pointsOf(numberAttribute(size, "cx", usual[0])),
		height: pointsOf(numberAttribute(size, "cy", usual[1])),
	};
}

const presentations = new WeakMap<OfficePackage, Presentation>();

/** Reads the presentation a package holds. Throws when it holds none, or one with broken parts. */
export function readPresentation(pack: OfficePackage): Presentation {
	const known = presentations.get(pack);
	if (known !== undefined) return known;
	const path = mainPart(pack);
	const root = readPart(pack, path);
	if (root.name !== "p:presentation") throw new Error("The package holds no presentation");
	const defaults: Defaults = {
		defaultStyle: findChild(root, "p:defaultTextStyle"),
		tableStyles: findPart(pack, relatedPart(pack, path, "tableStyles") ?? ""),
	};
	const masters = listedParts(pack, { path, list: findChild(root, "p:sldMasterIdLst") }).map(
		(each) => readMaster(pack, each, defaults),
	);
	const size = findChild(root, "p:sldSz");
	const firstNumber = numberAttribute(root, "firstSlideNum", 1);
	const presentation: Presentation = {
		size: readSize(size, SLIDE_SIZE),
		sizeType: size?.attributes.type,
		firstNumber,
		notesSize: readSize(findChild(root, "p:notesSz"), NOTES_SIZE),
		masters,
		slides: slidePaths(pack).map((each, index) =>
			readSlide(pack, { path: each, number: firstNumber + index, masters, defaults }),
		),
		sections: readSections(root),
	};
	presentations.set(pack, presentation);
	return presentation;
}

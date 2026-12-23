import type { DrawingContext } from "./colour.ts";
import { type DrawnFill, NO_FILL, ownFill, referencedFill } from "./fill.ts";
import { type DrawnObject, readObjects, type Sheet } from "./objects.ts";
import {
	findPart,
	type OfficePackage,
	readPart,
	relatedPart,
	relationshipsOf,
	relationshipsPath,
} from "./package.ts";
import { isFooter, placeholderOf, shapesOf } from "./placeholder.ts";
import { plainText } from "./text.ts";
import { readTheme, type Theme } from "./theme.ts";
import { pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	findChild,
	numberAttribute,
	textInside,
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
	readonly notes: string;
	readonly objects: readonly DrawnObject[];
	/** The master's and layout's objects that it shows behind its own. */
	readonly behind: readonly DrawnObject[];
	readonly background: DrawnFill;
	/** What its colours are read against. */
	readonly colours: DrawingContext;
}

/** The open presentation, read from its package. */
export interface Presentation {
	readonly size: { readonly width: number; readonly height: number };
	readonly masters: readonly Master[];
	readonly slides: readonly DrawnSlide[];
}

const DEFAULT_WIDTH = 12_192_000;
const DEFAULT_HEIGHT = 6_858_000;

interface Reading {
	readonly from: readonly unknown[];
	readonly value: unknown;
}

const readings = new WeakMap<XmlElement, Map<string, Reading>>();

/**
 * What `read` makes of the part at `path`, kept until its root or one of the other things it is
 * read from changes. So an edit reads again, and the interface draws again, only what it touched.
 */
function readOnce<Value>(
	{ path, root }: { path: string; root: XmlElement },
	from: readonly unknown[],
	read: () => Value,
): Value {
	const known = readings.get(root) ?? new Map<string, Reading>();
	readings.set(root, known);
	const last = known.get(path);
	if (last?.from.length === from.length && last.from.every((each, at) => each === from[at])) {
		return last.value as Value;
	}
	const value = read();
	known.set(path, { from, value });
	return value;
}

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

function imagesOf(pack: OfficePackage, path: string): ReadonlyMap<string, string> {
	const images = relationshipsOf(pack, path).filter((each) => each.kind === "image");
	return new Map(images.map((each) => [each.id, each.target]));
}

/** The colour map a layout or slide sets over its master's, if any. */
function overriddenMap(root: XmlElement): Readonly<Record<string, string>> | undefined {
	return findChild(root, "p:clrMapOvr/a:overrideClrMapping")?.attributes;
}

function readBackground(root: XmlElement, context: DrawingContext): DrawnFill | undefined {
	const background = findChild(root, "p:cSld/p:bg");
	if (background === undefined) return undefined;
	const reference = findChild(background, "p:bgRef");
	return reference === undefined
		? ownFill(findChild(background, "p:bgPr"), context)
		: referencedFill(reference, context);
}

function readLayout(pack: OfficePackage, path: string, master: Sheet): Layout {
	const root = readPart(pack, path);
	return readOnce({ path, root }, [master.root, master.context.theme, master.defaultStyle], () => {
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

function readMaster(
	pack: OfficePackage,
	path: string,
	defaultStyle: Sheet["defaultStyle"],
): Master {
	const root = readPart(pack, path);
	const theme = readTheme(readPart(pack, relatedPart(pack, path, "theme") ?? ""));
	const map = findChild(root, "p:clrMap")?.attributes ?? {};
	const sheet: Sheet = {
		root,
		layout: undefined,
		master: undefined,
		context: { theme, map, images: imagesOf(pack, path) },
		textStyles: findChild(root, "p:txStyles"),
		defaultStyle,
		number: 0,
	};
	const layouts = listedParts(pack, { path, list: findChild(root, "p:sldLayoutIdLst") }).map(
		(each) => readLayout(pack, each, sheet),
	);
	return readOnce({ path, root }, [theme, defaultStyle, ...layouts], () => ({
		path,
		root,
		theme,
		layouts,
		objects: readObjects(sheet),
		background: readBackground(root, sheet.context),
	}));
}

/** A notes page's text: that of its body placeholder, paragraphs joined by "\n". */
function notesText(notes: XmlElement | undefined): string {
	const body = shapesOf(notes).find((shape) => placeholderOf(shape)?.type === "body");
	return childrenNamed(findChild(body, "p:txBody"), "a:p")
		.map((paragraph) =>
			childElements(paragraph)
				.map((run) => (run.name === "a:br" ? "\v" : textInside(findChild(run, "a:t"))))
				.join(""),
		)
		.join("\n");
}

function showsNumber(element: XmlElement): boolean {
	return childElements(element).some(
		(each) => (each.name === "a:fld" && each.attributes.type === "slidenum") || showsNumber(each),
	);
}

/** Whether a layout or slide shows the objects of what is behind it. */
function showsBehind(root: XmlElement): boolean {
	return booleanAttribute(root, "showMasterSp") ?? true;
}

/** The objects of a layout or master that slides show: those that are no placeholders. */
function ownObjects(pattern: Pattern): DrawnObject[] {
	return pattern.objects.filter((object) => object.placeholder === null);
}

/** The master's and layout's own objects that a slide with the layout has behind it. */
function objectsBehind(layout: Layout, master: Master): DrawnObject[] {
	const patterns = showsBehind(layout.root) ? [master, layout] : [layout];
	return patterns.flatMap(ownObjects);
}

/** What drawing a slide takes. */
export type SlideDrawing = Pick<DrawnSlide, "master" | "objects" | "behind" | "background">;

/** A layout of `master` drawn as a slide, with the placeholders that a new slide gets. */
export function drawnLayout(layout: Layout, master: Master): SlideDrawing {
	return {
		master,
		objects: layout.objects.filter(
			({ placeholder }) => placeholder !== null && !isFooter({ type: placeholder }),
		),
		behind: objectsBehind(layout, master),
		background: layout.background ?? master.background ?? NO_FILL,
	};
}

function slideTitle(objects: readonly DrawnObject[]): string {
	const title = objects.find((each) => ["title", "ctrTitle"].includes(each.placeholder ?? ""));
	return plainText(title?.text ?? null)
		.replace(/\s+/g, " ")
		.trim();
}

interface SlidePlace {
	readonly path: string;
	readonly number: number;
	readonly masters: readonly Master[];
	readonly defaultStyle: XmlElement | undefined;
}

function readSlide(pack: OfficePackage, place: SlidePlace): DrawnSlide {
	const { path, masters, defaultStyle } = place;
	const root = readPart(pack, path);
	const layoutPath = relatedPart(pack, path, "slideLayout");
	const master = masters.find((each) => each.layouts.some((layout) => layout.path === layoutPath));
	const layout = master?.layouts.find((each) => each.path === layoutPath);
	if (master === undefined || layout === undefined) {
		throw new Error(`The slide ${path} has no layout`);
	}
	const relationships = findPart(pack, relationshipsPath(path));
	const notes = findPart(pack, relatedPart(pack, path, "notesSlide") ?? "");
	const number = showsNumber(root) ? place.number : 0;
	return readOnce({ path, root }, [layout, master, relationships, notes, number], () => {
		const map = overriddenMap(root) ?? findChild(master.root, "p:clrMap")?.attributes ?? {};
		const context = { theme: master.theme, map, images: imagesOf(pack, path) };
		const objects = readObjects({
			root,
			layout: layout.root,
			master: master.root,
			context,
			textStyles: findChild(master.root, "p:txStyles"),
			defaultStyle,
			number,
		});
		return {
			path,
			master,
			layout,
			hidden: booleanAttribute(root, "show") === false,
			title: slideTitle(objects),
			notes: notesText(notes),
			objects,
			behind: showsBehind(root) ? objectsBehind(layout, master) : [],
			background:
				readBackground(root, context) ?? layout.background ?? master.background ?? NO_FILL,
			colours: context,
		};
	});
}

const presentations = new WeakMap<OfficePackage, Presentation>();

/** Reads the presentation a package holds. Throws when it holds none, or one with broken parts. */
export function readPresentation(pack: OfficePackage): Presentation {
	const known = presentations.get(pack);
	if (known !== undefined) return known;
	const path = mainPart(pack);
	const root = readPart(pack, path);
	if (root.name !== "p:presentation") throw new Error("The package holds no presentation");
	const defaultStyle = findChild(root, "p:defaultTextStyle");
	const masters = listedParts(pack, { path, list: findChild(root, "p:sldMasterIdLst") }).map(
		(each) => readMaster(pack, each, defaultStyle),
	);
	const size = findChild(root, "p:sldSz");
	const presentation: Presentation = {
		size: {
			width: pointsOf(numberAttribute(size, "cx", DEFAULT_WIDTH)),
			height: pointsOf(numberAttribute(size, "cy", DEFAULT_HEIGHT)),
		},
		masters,
		slides: slidePaths(pack).map((each, index) =>
			readSlide(pack, { path: each, number: index + 1, masters, defaultStyle }),
		),
	};
	presentations.set(pack, presentation);
	return presentation;
}

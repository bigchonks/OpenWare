import type { SlidesView } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import {
	findPart,
	type OfficePackage,
	readPart,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { mainPart } from "./presentation.ts";
import { SHEET_NAMESPACES } from "./sheet-xml.ts";
import { element, withAttribute, type XmlElement } from "./xml.ts";

/** The views Slides has so far. */
export type View = Extract<
	SlidesView,
	"normal" | "outline" | "slide-sorter" | "notes-page" | "reading" | "slide-master"
>;

const [view, setView] = createSignal<View>("normal");
/** Whether the notes pane shows in the views that have one. */
const [notesShown, setNotesShown] = createSignal(true);
/** Whether the thumbnail pane shows in Normal view. */
const [thumbnailsShown, setThumbnailsShown] = createSignal(true);

/** The views that each keep a zoom of their own. The Outline shares the one of Normal view, as both show the slide editor. */
type ZoomedView = Exclude<View, "outline">;

/** The zoom of each view in per cent, or "fit" while it follows the window's size. */
type Zooms = Readonly<Record<ZoomedView, number | "fit">>;

/** How a presentation opens in each view. */
const OPENING_ZOOMS: Zooms = {
	normal: "fit",
	"slide-sorter": 100,
	"notes-page": "fit",
	reading: "fit",
	"slide-master": "fit",
};

const [zooms, setZooms] = createSignal(OPENING_ZOOMS);

export { notesShown, setNotesShown, setThumbnailsShown, setView, thumbnailsShown, view };

function zoomedView(): ZoomedView {
	const shown = view();
	return shown === "outline" ? "normal" : shown;
}

/** The zoom that the view showing now is set to, in per cent, or "fit". */
export function viewZoom(): number | "fit" {
	return zooms()[zoomedView()];
}

/** Sets the zoom of the view showing now. The other views keep theirs. */
export function setViewZoom(zoom: number | "fit"): void {
	setZooms((before) => ({ ...before, [zoomedView()]: zoom }));
}

/** Gives every view the zoom that a presentation opens with. */
export function resetZooms(): void {
	setZooms(OPENING_ZOOMS);
}

const VIEW_PROPERTIES = "ppt/viewProps.xml";
const VIEW_PROPERTIES_TYPE =
	"application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml";

/** The views a file remembers, as p:viewPr's lastView names them. Reading View and Slide Master view are left as the file closes. */
const SAVED_VIEWS: Readonly<Record<string, View>> = {
	sldView: "normal",
	outlineView: "outline",
	sldSorterView: "slide-sorter",
	notesView: "notes-page",
};

function savedName(shown: View): string {
	const found = Object.entries(SAVED_VIEWS).find(([, each]) => each === shown);
	return found?.[0] ?? "sldView";
}

/** The p:viewPr that holds a presentation's view properties, or undefined where its file has none. */
export function viewProperties(pack: OfficePackage): XmlElement | undefined {
	return findPart(pack, relatedPart(pack, mainPart(pack), "viewProps") ?? "");
}

/** The view a presentation was saved in: Normal where its file names none, or one that Slides has not. */
export function savedView(pack: OfficePackage): View {
	const name = viewProperties(pack)?.attributes.lastView ?? "";
	return Object.hasOwn(SAVED_VIEWS, name) ? (SAVED_VIEWS[name] ?? "normal") : "normal";
}

/** Adds the part that holds a presentation's view properties. */
function addProperties(start: OfficePackage): OfficePackage {
	const pack = withPart(start, VIEW_PROPERTIES, element("p:viewPr", SHEET_NAMESPACES));
	const typed = withContentType(pack, VIEW_PROPERTIES, VIEW_PROPERTIES_TYPE);
	return relateParts(typed, mainPart(typed), "viewProps", VIEW_PROPERTIES).pack;
}

/** The package with its view properties changed, which it gets where it has none. */
export function withViewProperties(
	start: OfficePackage,
	change: (properties: XmlElement) => XmlElement,
): OfficePackage {
	const known = relatedPart(start, mainPart(start), "viewProps");
	const pack = known === undefined ? addProperties(start) : start;
	const path = known ?? VIEW_PROPERTIES;
	return withPart(pack, path, change(readPart(pack, path)));
}

/** The package remembering `shown` as the view it was saved in. One that does already stays as it is. */
export function withSavedView(start: OfficePackage, shown: View): OfficePackage {
	const name = savedName(shown);
	if (savedName(savedView(start)) === name) return start;
	return withViewProperties(start, (properties) => withAttribute(properties, "lastView", name));
}

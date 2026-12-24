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
import { element, withAttribute } from "./xml.ts";

/** The views Slides has so far. */
export type View = Extract<
	SlidesView,
	"normal" | "outline" | "slide-sorter" | "notes-page" | "reading"
>;

const [view, setView] = createSignal<View>("normal");
/** Whether the notes pane shows in the views that have one. */
const [notesShown, setNotesShown] = createSignal(true);

export { notesShown, setNotesShown, setView, view };

const VIEW_PROPERTIES = "ppt/viewProps.xml";
const VIEW_PROPERTIES_TYPE =
	"application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml";

/** The views a file remembers, as p:viewPr's lastView names them. Reading View is left as the file closes. */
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

/** The view a presentation was saved in: Normal where its file names none, or one that Slides has not. */
export function savedView(pack: OfficePackage): View {
	const root = findPart(pack, relatedPart(pack, mainPart(pack), "viewProps") ?? "");
	const name = root?.attributes.lastView ?? "";
	return Object.hasOwn(SAVED_VIEWS, name) ? (SAVED_VIEWS[name] ?? "normal") : "normal";
}

/** Adds the part that holds a presentation's view properties. */
function addProperties(start: OfficePackage): OfficePackage {
	const pack = withPart(start, VIEW_PROPERTIES, element("p:viewPr", SHEET_NAMESPACES));
	const typed = withContentType(pack, VIEW_PROPERTIES, VIEW_PROPERTIES_TYPE);
	return relateParts(typed, mainPart(typed), "viewProps", VIEW_PROPERTIES).pack;
}

/** The package remembering `shown` as the view it was saved in. One that does already stays as it is. */
export function withSavedView(start: OfficePackage, shown: View): OfficePackage {
	const name = savedName(shown);
	if (savedName(savedView(start)) === name) return start;
	const known = relatedPart(start, mainPart(start), "viewProps");
	const pack = known === undefined ? addProperties(start) : start;
	const path = known ?? VIEW_PROPERTIES;
	return withPart(pack, path, withAttribute(readPart(pack, path), "lastView", name));
}

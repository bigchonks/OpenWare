import type { PressZoom } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import type { OfficePackage } from "./package.ts";
import { settingsOf, withSetting } from "./settings.ts";
import type { view } from "./view.ts";
import { element, findChild } from "./xml.ts";

export const LEAST_ZOOM = 10;
export const MOST_ZOOM = 500;
export const FULL_ZOOM = 100;

/** What a zoom fits to the window. */
export type ZoomFit = PressZoom["fit"];

/** A zoom as it was chosen: a percentage, or what the view fits to the window. */
export type ZoomChoice =
	| { readonly fit: "none"; readonly percent: number }
	| { readonly fit: "page-width" | "text-width" | "whole-page" }
	| { readonly fit: "many-pages"; readonly across: number; readonly down: number };

type ShownView = ReturnType<typeof view>;

const FULL_SIZE_CHOICE: ZoomChoice = { fit: "none", percent: FULL_ZOOM };

/** The zoom chosen in each view; the others show at full size. */
const [choices, setChoices] = createSignal<Partial<Record<ShownView, ZoomChoice>>>({});

/** The views whose zoom was chosen since the document was opened. */
const [chosenViews, setChosenViews] = createSignal<readonly ShownView[]>([]);

/** Whether the zoom of a view was chosen, and is not only what the document was saved with. */
export function isZoomChosen(shown: ShownView): boolean {
	return chosenViews().includes(shown);
}

export function zoomChoice(shown: ShownView): ZoomChoice {
	return choices()[shown] ?? FULL_SIZE_CHOICE;
}

export function chooseZoom(shown: ShownView, choice: ZoomChoice): void {
	batch(() => {
		setChoices({ ...choices(), [shown]: choice });
		setChosenViews([...new Set([...chosenViews(), shown])]);
	});
}

/** The per cent nearest to a number that a view can show. */
export function withinZooms(percent: number): number {
	return Math.min(MOST_ZOOM, Math.max(LEAST_ZOOM, percent));
}

// The zoom a file is saved with, which is Print Layout's

/** What the w:val of a w:zoom reads for what it fits to the window; Word has none for many pages. */
const SAVED_FITS = {
	"page-width": "bestFit",
	"text-width": "textFit",
	"whole-page": "fullPage",
} as const;

function savedChoice(pack: OfficePackage, main: string): ZoomChoice {
	const attributes = findChild(settingsOf(pack, main), "w:zoom")?.attributes ?? {};
	for (const fit of ["page-width", "text-width", "whole-page"] as const) {
		if (attributes["w:val"] === SAVED_FITS[fit]) return { fit };
	}
	const percent = Number.parseInt(attributes["w:percent"] ?? "", 10);
	return Number.isNaN(percent) ? FULL_SIZE_CHOICE : { fit: "none", percent: withinZooms(percent) };
}

/** Takes up the zoom that the document at `main` was saved with, and full size in the other views. */
export function openZoom(pack: OfficePackage, main: string): void {
	batch(() => {
		setChoices({ "print-layout": savedChoice(pack, main) });
		setChosenViews([]);
	});
}

/** The package with the zoom of Print Layout, which comes to `percent` now. */
export function withZoom(pack: OfficePackage, main: string, percent: number): OfficePackage {
	const { fit } = zoomChoice("print-layout");
	const saved = findChild(settingsOf(pack, main), "w:zoom")?.attributes ?? {};
	const value = fit === "none" || fit === "many-pages" ? undefined : SAVED_FITS[fit];
	const savedPercent = Number.parseInt(saved["w:percent"] ?? `${FULL_ZOOM}`, 10);
	const savedValue = saved["w:val"] === "none" ? undefined : saved["w:val"];
	if (savedPercent === percent && savedValue === value) return pack;
	return withSetting(pack, main, element("w:zoom", { "w:val": value, "w:percent": percent }));
}

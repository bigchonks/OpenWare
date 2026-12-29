import type { PressReading, PressView } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import type { OfficePackage } from "./package.ts";
import { settingsOf, withoutSetting, withSetting } from "./settings.ts";
import { element, findChild } from "./xml.ts";

/** The views the document is worked on in. */
export type WorkingView = Extract<PressView, "print-layout" | "web-layout" | "draft" | "outline">;

/** How Read Mode shows the text, as view.read-options names it. */
export type ReadingSettings = Omit<PressReading, "screen" | "screens">;

const FIRST_SETTINGS: ReadingSettings = {
	columnWidth: "default",
	pageColour: "none",
	layout: "column",
};

/** The view that the document is worked on in, which Read Mode goes back to. */
const [workingView, setWorkingView] = createSignal<WorkingView>("print-layout");
const [isReading, setIsReading] = createSignal(false);
const [readingSettings, setReadingSettings] = createSignal(FIRST_SETTINGS);

export { isReading, readingSettings, setIsReading, setReadingSettings };

/** The view that is shown. */
export function view(): WorkingView | "read-mode" {
	return isReading() ? "read-mode" : workingView();
}

/** Whether the view shows neither pages nor the objects that text goes round. */
export function hidesFloating(): boolean {
	return view() === "draft" || view() === "outline";
}

/** Shows the document in a view to work on it, which ends Read Mode. */
export function showView(next: WorkingView): void {
	batch(() => {
		setIsReading(false);
		setWorkingView(next);
	});
}

/** Has Read Mode show the text as it does at first. */
export function resetReadingSettings(): void {
	setReadingSettings(FIRST_SETTINGS);
}

// The view a file is saved in

/** What the w:view of a document's settings reads for each view; Print Layout has none. */
const SAVED_VIEWS: Readonly<Record<Exclude<WorkingView, "print-layout">, string>> = {
	"web-layout": "web",
	draft: "normal",
	outline: "outline",
};

/** The view that the document at `main` was saved in: Print Layout where its settings tell of none that Press has. */
export function savedView(pack: OfficePackage, main: string): WorkingView {
	const saved = findChild(settingsOf(pack, main), "w:view")?.attributes["w:val"];
	const views = ["web-layout", "draft", "outline"] as const;
	return views.find((each) => SAVED_VIEWS[each] === saved) ?? "print-layout";
}

/** The package with the view that the document at `main` is worked on in now. */
export function withWorkingView(pack: OfficePackage, main: string): OfficePackage {
	const now = workingView();
	if (savedView(pack, main) === now) return pack;
	if (now === "print-layout") return withoutSetting(pack, main, "w:view");
	return withSetting(pack, main, element("w:view", { "w:val": SAVED_VIEWS[now] }));
}

import type { SlidesWindowPart } from "@openware/tool-sdk/headless";
import { taskPane } from "./task-pane.ts";
import { notesShown, thumbnailsShown, type View, view } from "./view.ts";

/** The parts of the window between the toolbars and the status bar in each view, besides the notes pane and a task pane. The last is the one that the view is for. */
const WORKSPACE_PARTS: Readonly<
	Record<View, readonly [...SlidesWindowPart[], main: SlidesWindowPart]>
> = {
	normal: ["thumbnails", "slide-editor"],
	outline: ["outline", "slide-editor"],
	"slide-sorter": ["slide-sorter"],
	"notes-page": ["slide-editor"],
	reading: ["reading-view"],
	"slide-master": ["thumbnails", "slide-editor"],
};

/** Whether the thumbnail pane is hidden, which it can be in Normal view alone. */
export function hidesThumbnails(): boolean {
	return view() === "normal" && !thumbnailsShown();
}

/** Whether the notes pane shows below the slide editor. */
export function hasNotesPane(): boolean {
	return notesShown() && (view() === "normal" || view() === "outline");
}

/** Whether the open task pane shows: Reading View has the workspace to itself, and Slide Master view has no slide to format, but a background. */
export function hasTaskPane(): boolean {
	const pane = taskPane();
	if (view() === "slide-master") return pane === "format-background";
	return pane !== null && view() !== "reading";
}

/** The part of the window that the view showing now is for, which always shows. */
export function mainPart(): SlidesWindowPart {
	return WORKSPACE_PARTS[view()].at(-1) ?? "slide-editor";
}

/** The parts of the window that show now, from the top down. */
export function shownParts(): SlidesWindowPart[] {
	const parts = WORKSPACE_PARTS[view()];
	return [
		"menu-bar",
		"toolbar-row",
		...(hidesThumbnails() ? parts.filter((part) => part !== "thumbnails") : parts),
		...(hasNotesPane() ? (["notes"] as const) : []),
		...(hasTaskPane() ? (["task-pane"] as const) : []),
		"status-bar",
	];
}

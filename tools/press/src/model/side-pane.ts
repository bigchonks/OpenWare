import { createSignal } from "solid-js";
import { t } from "../text.ts";
import { hidesFloating } from "./view.ts";

/** The task panes of the side panel, which shows one at a time, each with its name. */
const PANES = {
	spelling: () => t("spelling.title"),
	comments: () => t("comments.menu"),
	"format-shape": () => t("shapes.format"),
	"format-picture": () => t("pictures.format"),
	"alt-text": () => t("alt-text.title"),
	selection: () => t("selection-pane.title"),
	styles: () => t("styles.styles"),
} as const;

type SidePane = keyof typeof PANES;

/** The task pane that was opened last, or null once it is closed. */
const [openedPane, setSidePane] = createSignal<SidePane | null>(null);

export { setSidePane };

/** The task pane that is open, or null while none is. The list of a page's objects is away in the views that show none. */
export function sidePane(): SidePane | null {
	const opened = openedPane();
	return opened === "selection" && hidesFloating() ? null : opened;
}

/** The name of the task pane that is open, or null while none is. */
export function sidePaneName(): string | null {
	const open = sidePane();
	return open === null ? null : PANES[open]();
}

import { createSignal } from "solid-js";
import { t } from "../text.ts";

/** The task panes of the side panel, which shows one at a time, each with its name. */
const PANES = {
	spelling: () => t("spelling.title"),
	comments: () => t("comments.menu"),
	"format-shape": () => t("shapes.format"),
	"format-picture": () => t("pictures.format"),
	"alt-text": () => t("alt-text.title"),
	styles: () => t("styles.styles"),
} as const;

type SidePane = keyof typeof PANES;

/** The task pane that is open, or null while none is. */
const [sidePane, setSidePane] = createSignal<SidePane | null>(null);

export { setSidePane, sidePane };

/** The name of the task pane that is open, or null while none is. */
export function sidePaneName(): string | null {
	const open = sidePane();
	return open === null ? null : PANES[open]();
}

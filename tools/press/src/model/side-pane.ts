import { createSignal } from "solid-js";

/** The task panes of the side panel, which shows one at a time. */
type SidePane = "spelling" | "comments" | "format-shape";

/** The task pane that is open, or null while none is. */
const [sidePane, setSidePane] = createSignal<SidePane | null>(null);

export { setSidePane, sidePane };

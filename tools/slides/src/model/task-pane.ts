import { batch, createSignal } from "solid-js";

/** The task panes the side panel can hold. */
type TaskPane = "format-shape" | "selection-pane";

/** The sections the Format Shape pane has so far. */
export const PANE_SECTIONS = ["fill", "line", "size"] as const;

type PaneSection = (typeof PANE_SECTIONS)[number];

/** The task pane open in the side panel, or null while none is. */
const [taskPane, setTaskPane] = createSignal<TaskPane | null>(null);
/** The section the pane was opened at last. It tells of each opening, also at the same section. */
const [paneSection, setPaneSection] = createSignal<PaneSection>("fill", { equals: false });

export { paneSection, taskPane };

/** Opens a task pane in the side panel, in place of the pane open there. One with sections opens at `section`. */
export function openTaskPane(pane: TaskPane, section?: PaneSection): void {
	batch(() => {
		if (section !== undefined) setPaneSection(section);
		setTaskPane(pane);
	});
}

export function closeTaskPane(): void {
	setTaskPane(null);
}

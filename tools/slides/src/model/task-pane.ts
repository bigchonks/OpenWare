import { createSignal } from "solid-js";

/** The task panes the side panel can hold. */
type TaskPane = "format-shape";

/** The task pane open in the side panel, or null while none is. */
const [taskPane, setTaskPane] = createSignal<TaskPane | null>(null);

export { taskPane };

/** Opens a task pane in the side panel, in place of the one open there. */
export function openTaskPane(pane: TaskPane): void {
	setTaskPane(pane);
}

export function closeTaskPane(): void {
	setTaskPane(null);
}

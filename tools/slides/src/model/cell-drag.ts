import { createSignal } from "solid-js";

/** Whether a person is dragging across cells to select them. The browser selects text under the pointer meanwhile, which is not theirs. */
export const [isDraggingCells, setDraggingCells] = createSignal(false);

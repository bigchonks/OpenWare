import { createSignal } from "solid-js";

/** Whether the selected picture is being cropped, its whole image showing around its frame. It lasts until something else is selected. */
const [cropMode, setCropMode] = createSignal(false);

export { cropMode, setCropMode };

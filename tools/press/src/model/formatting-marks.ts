import { createSignal } from "solid-js";

/** Whether the pages show formatting marks. It is how the document is looked at, and no part of it. */
const [formattingMarks, setFormattingMarks] = createSignal(false);

export { formattingMarks, setFormattingMarks };

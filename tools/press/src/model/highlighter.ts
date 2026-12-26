import { createSignal } from "solid-js";

/** The colour of the highlighter pen while it is on, as text.highlight names it, or null while it is off. */
const [highlighter, setHighlighter] = createSignal<string | null>(null);

export { highlighter, setHighlighter };

/** Turns the highlighter pen off. */
export function endHighlighter(): void {
	setHighlighter(null);
}

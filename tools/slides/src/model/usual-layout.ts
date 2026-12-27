import type { Layout } from "./presentation.ts";

/** The layout New Slide picks after a slide with the layout `current`: Title and Content after a Title Slide, else that slide's, or Title Slide without slides. */
export function usualLayout(
	layouts: readonly Layout[],
	current: Layout | undefined,
): Layout | undefined {
	if (current !== undefined && current.type !== "title") return current;
	const type = current === undefined ? "title" : "obj";
	return layouts.find((layout) => layout.type === type) ?? current ?? layouts[0];
}

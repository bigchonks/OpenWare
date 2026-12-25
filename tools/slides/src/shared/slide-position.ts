/** The position, from 1, of the slide whose option in the thumbnail pane this is. The options of collapsed sections are left out, so its place among the others tells less. */
export function slidePosition(option: Element): number {
	return Number(option.getAttribute("aria-posinset"));
}

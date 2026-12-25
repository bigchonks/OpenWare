/** The headers of the sections in the thumbnail pane, in order. */
export function sectionHeaders(pane: Element | null | undefined): HTMLElement[] {
	return [...(pane?.querySelectorAll<HTMLElement>(".section-header") ?? [])];
}

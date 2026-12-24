/** The names of the objects at an element of the slide editor, from the innermost to the group around them all. */
export function objectNamesAt(target: Element | null): string[] {
	const object = target?.closest<HTMLElement>("[data-object]");
	if (!object) return [];
	return [object.dataset.object ?? "", ...objectNamesAt(object.parentElement)];
}

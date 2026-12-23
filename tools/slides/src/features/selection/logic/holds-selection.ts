interface Named {
	readonly name: string;
	readonly children: readonly Named[];
}

/** Whether an object is among those selected, or one inside it is. */
export function holdsSelection(object: Named, selected: ReadonlySet<string>): boolean {
	return (
		selected.has(object.name) || object.children.some((child) => holdsSelection(child, selected))
	);
}

/** The lines of a grid along one axis, in points. */
export interface GridAxis {
	readonly origin: number;
	readonly spacing: number;
}

/** The line of a grid that is nearest to a place. The lines go on before the grid's origin too. */
export function nearestGridLine(place: number, { origin, spacing }: GridAxis): number {
	return origin + Math.round((place - origin) / spacing) * spacing;
}

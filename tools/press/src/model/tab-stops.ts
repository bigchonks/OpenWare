/** How far from a stop a place still counts as at it, in points. */
const AT_STOP = 0.01;

/** The first default tab stop after a place, the stops being `every` points apart. */
export function nextStop(place: number, every: number): number {
	return (Math.floor((place + AT_STOP) / every) + 1) * every;
}

/** The last default tab stop before a place, the stops being `every` points apart. */
export function previousStop(place: number, every: number): number {
	return (Math.ceil((place - AT_STOP) / every) - 1) * every;
}

/** Where the pointer is on the slide that `layer` covers, in points from its corner at `scale` pixels per point. */
export function pointOnLayer(
	event: MouseEvent,
	layer: HTMLElement,
	scale: number,
): { x: number; y: number } {
	const corner = layer.getBoundingClientRect();
	return { x: (event.clientX - corner.left) / scale, y: (event.clientY - corner.top) / scale };
}

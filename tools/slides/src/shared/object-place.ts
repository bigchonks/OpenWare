interface Corner {
	readonly left: number;
	readonly top: number;
}

interface Placed extends Corner {
	readonly width: number;
	readonly height: number;
	readonly rotation: number;
}

/** Where an object is drawn, as CSS properties: `scale` pixels per point from `origin`, the corner of the group holding it. */
export function objectPlace(
	object: Placed,
	origin: Corner = { left: 0, top: 0 },
	scale = 1,
): Record<"left" | "top" | "width" | "height" | "transform", string> {
	return {
		left: `${(object.left - origin.left) * scale}px`,
		top: `${(object.top - origin.top) * scale}px`,
		width: `${object.width * scale}px`,
		height: `${object.height * scale}px`,
		transform: `rotate(${object.rotation}deg)`,
	};
}

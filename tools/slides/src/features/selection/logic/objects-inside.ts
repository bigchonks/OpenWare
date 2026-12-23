interface Rectangle {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

interface Turned extends Rectangle {
	/** Degrees clockwise about the frame's centre. */
	readonly rotation: number;
}

/** The upright rectangle that a turned frame fills. */
function boundsOf({ left, top, width, height, rotation }: Turned): Rectangle {
	const angle = (rotation * Math.PI) / 180;
	const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
	const across = width * cos + height * sin;
	const down = width * sin + height * cos;
	return {
		left: left + (width - across) / 2,
		top: top + (height - down) / 2,
		width: across,
		height: down,
	};
}

/** The objects that lie wholly inside `area` as they are drawn. */
export function objectsInside<Item extends Turned>(
	objects: readonly Item[],
	area: Rectangle,
): Item[] {
	return objects.filter((object) => {
		const bounds = boundsOf(object);
		const startsInside = bounds.left >= area.left && bounds.top >= area.top;
		const endsAcross = bounds.left + bounds.width <= area.left + area.width;
		return startsInside && endsAcross && bounds.top + bounds.height <= area.top + area.height;
	});
}

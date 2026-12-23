interface Turned {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	readonly rotation: number;
}

interface Flipped extends Turned {
	readonly flipH: boolean;
	readonly flipV: boolean;
}

/** A CSS transform about an object's centre, where the slide's corner is the origin. */
function aboutCentre({ left, top, width, height }: Turned, transform: string): string {
	const [x, y] = [left + width / 2, top + height / 2];
	return `translate(${x}px, ${y}px) ${transform} translate(${-x}px, ${-y}px)`;
}

/**
 * The CSS transform that lays the slide unturned under an object, inside that object's own flipped
 * and turned frame: it undoes the object's flips and turn, then the turns of `groups`, the groups
 * holding it from the innermost out.
 */
export function slideUnder(object: Flipped, groups: readonly Turned[]): string {
	const flips = `scale(${object.flipH ? -1 : 1}, ${object.flipV ? -1 : 1})`;
	const turns = [object, ...groups].map((each) =>
		aboutCentre(each, `rotate(${-each.rotation}deg)`),
	);
	return [aboutCentre(object, flips), ...turns].join(" ");
}

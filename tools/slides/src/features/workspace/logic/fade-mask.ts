interface Box {
	readonly width: number;
	readonly height: number;
}

/** How a reflection fades out, up from the lower edge of what it reflects. */
interface Fade {
	/** How far the box is turned beside the fade, in degrees. */
	readonly turn: number;
	/** How far below the box's middle the fade starts, and how far up from there it ends. */
	readonly edge: number;
	readonly length: number;
	/** How opaque it is where it starts and where it ends, from 0 to 1. */
	readonly startOpacity: number;
	readonly endOpacity: number;
}

/** The CSS image that masks a box so that only a fading part along its lower edge shows. */
export function fadeMask({ width, height }: Box, fade: Fade): string {
	const angle = (fade.turn * Math.PI) / 180;
	// CSS runs a gradient through the box's middle, from corner to corner.
	const reach = Math.abs(width * Math.sin(angle)) + Math.abs(height * Math.cos(angle));
	const start = reach / 2 - fade.edge;
	const end = start + fade.length;
	const stops = [
		`rgb(0 0 0 / ${fade.startOpacity}) ${start}px`,
		`rgb(0 0 0 / ${fade.endOpacity}) ${end}px`,
		`transparent ${end}px`,
	];
	return `linear-gradient(${-fade.turn}deg, ${stops.join(", ")})`;
}

import { cssColour } from "../../../shared/css-colour.ts";

interface Gradient {
	readonly stops: readonly {
		readonly position: number;
		readonly colour: { readonly hex: string; readonly transparency: number };
	}[];
	/** Degrees clockwise from left to right, or null for one that spreads. */
	readonly angle: number | null;
	/** Where one that spreads starts, as shares across and down. */
	readonly focus: { readonly x: number; readonly y: number };
}

/** A gradient as a CSS background image. */
export function cssGradient({ stops, angle, focus }: Gradient): string {
	const colours = stops
		.map(({ position, colour }) => `${cssColour(colour)} ${position * 100}%`)
		.join(", ");
	// CSS counts its angles from bottom to top.
	return angle === null
		? `radial-gradient(farthest-corner at ${focus.x * 100}% ${focus.y * 100}%, ${colours})`
		: `linear-gradient(${angle + 90}deg, ${colours})`;
}

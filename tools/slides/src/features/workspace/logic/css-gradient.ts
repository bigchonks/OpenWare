import { cssColour } from "../../../shared/css-colour.ts";

interface Gradient {
	readonly stops: readonly {
		readonly position: number;
		readonly colour: { readonly hex: string; readonly transparency: number };
	}[];
	/** Degrees clockwise from left to right, or null for one that spreads from the centre. */
	readonly angle: number | null;
}

/** A gradient as a CSS background image. */
export function cssGradient({ stops, angle }: Gradient): string {
	const colours = stops
		.map(({ position, colour }) => `${cssColour(colour)} ${position * 100}%`)
		.join(", ");
	// CSS counts its angles from bottom to top.
	return angle === null
		? `radial-gradient(farthest-corner, ${colours})`
		: `linear-gradient(${angle + 90}deg, ${colours})`;
}

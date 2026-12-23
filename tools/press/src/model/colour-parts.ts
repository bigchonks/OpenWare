import { hexOf, hslOf, rgbFromHsl, rgbOf } from "./colour-maths.ts";

/** The ways a colour is written as three numbers. */
export type ColourModel = "RGB" | "HSL";

/** A colour as three numbers from 0 to 255: red, green and blue, or hue, saturation and luminosity. */
export interface ColourParts {
	readonly model: ColourModel;
	readonly parts: readonly [number, number, number];
}

export const MOST_PART = 255;

const HEX = /^#?([0-9a-f]{6})$/i;

/** A colour given as #RRGGBB in the numbers of a model. */
export function partsOf(hex: string, model: ColourModel): ColourParts {
	const [hue, saturation, luminosity] = hslOf(rgbOf(hex));
	const [one, two, three] = model === "RGB" ? rgbOf(hex) : [hue / 360, saturation, luminosity];
	const written = (share: number) => Math.round(share * MOST_PART);
	return { model, parts: [written(one), written(two), written(three)] };
}

/** The colour that numbers make, as #RRGGBB. */
export function hexOfParts({ model, parts }: ColourParts): string {
	const [one, two, three] = parts;
	const shares = [one / MOST_PART, two / MOST_PART, three / MOST_PART] as const;
	if (model === "RGB") return hexOf(shares);
	return hexOf(rgbFromHsl([shares[0] * 360, shares[1], shares[2]]));
}

/** A colour typed as #RRGGBB, its # left out or not, or undefined for anything else. */
export function typedHex(text: string): string | undefined {
	const digits = HEX.exec(text.trim())?.[1];
	return digits === undefined ? undefined : `#${digits.toUpperCase()}`;
}

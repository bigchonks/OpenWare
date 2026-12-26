import { cssColour } from "../../../shared/css-colour.ts";
import { fontFamily } from "../../../shared/font-family.ts";

interface Colour {
	readonly hex: string;
	readonly transparency: number;
}

interface Bullet {
	readonly font: string | null;
	readonly colour: Colour | null;
	readonly size: { readonly unit: "percent" | "points"; readonly value: number };
}

/** The text that a bullet or number stands before. */
interface TextFormat {
	readonly font: string;
	readonly size: number;
	readonly colour: Colour;
}

/**
 * How a paragraph's bullet or number is drawn before text of a format, as CSS properties: like the
 * text, but for what the bullet sets itself. `scale` is what shrinking the text leaves of its size,
 * and `imageUrl` the picture that is the bullet, if one is.
 */
export function labelStyle(
	{ font, colour, size }: Bullet,
	text: TextFormat,
	scale: number,
	imageUrl: string | undefined,
): Record<string, string> {
	const points = size.unit === "points" ? size.value : (size.value / 100) * text.size;
	return {
		"font-family": `"${fontFamily(font ?? text.font)}", sans-serif`,
		"font-size": `${points * scale}px`,
		color: cssColour(colour ?? text.colour),
		...(imageUrl === undefined ? {} : { "background-image": `url("${imageUrl}")` }),
	};
}

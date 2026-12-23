import { hexOf, hslOf, type Rgb, rgbFromHsl, rgbOf } from "./colour-maths.ts";

type Numbers = readonly [number, number, number];

/** A colour as the Colours dialog's Custom tab shows it, each number from 0 to 255. */
export interface CustomColour {
	/** As #RRGGBB. */
	readonly hex: string;
	/** Red, green and blue. */
	readonly RGB: Numbers;
	/** Hue, saturation and luminosity. */
	readonly HSL: Numbers;
}

/** The colour models the Custom tab takes numbers in. */
export type ColourModel = "RGB" | "HSL";

const MOST = 255;

/** Changes shares from 0 to 1 to numbers from 0 to 255. */
function numbersOf([one, two, three]: Rgb): Numbers {
	const number = (share: number) => Math.round(share * MOST);
	return [number(one), number(two), number(three)];
}

/** The colour that #RRGGBB gives. */
export function customColour(hex: string): CustomColour {
	const rgb = rgbOf(hex);
	const [hue, saturation, luminance] = hslOf(rgb);
	return {
		hex: hexOf(rgb),
		RGB: numbersOf(rgb),
		HSL: numbersOf([hue / 360, saturation, luminance]),
	};
}

/** The colour with one number of a colour model changed. The other numbers of that model stay, also where the colour does not show them, as the hue of a grey. */
export function withNumber(
	colour: CustomColour,
	{ model, part }: { readonly model: ColourModel; readonly part: number },
	value: number,
): CustomColour {
	const numbers = colour[model].with(part, value);
	const [one = 0, two = 0, three = 0] = numbers.map((number) => number / MOST);
	if (model === "RGB") return customColour(hexOf([one, two, three]));
	const rgb = rgbFromHsl([one * 360, two, three]);
	const [hue = 0, saturation = 0, luminosity = 0] = numbers;
	return { hex: hexOf(rgb), RGB: numbersOf(rgb), HSL: [hue, saturation, luminosity] };
}

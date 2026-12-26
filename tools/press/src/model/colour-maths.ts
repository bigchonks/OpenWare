/** A colour as red, green and blue, each from 0 to 1. */
export type Rgb = readonly [number, number, number];

/** A colour as hue in degrees, and saturation and luminance from 0 to 1. */
export type Hsl = readonly [number, number, number];

function clamp(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/** Reads RRGGBB; anything else is black. */
export function rgbOf(hex: string): Rgb {
	const digits = hex.replace("#", "");
	const value = /^[0-9a-f]{6}$/i.test(digits) ? Number.parseInt(digits, 16) : 0;
	return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** Writes a colour as #RRGGBB in upper case. */
export function hexOf(colour: Rgb): string {
	const pairs = colour.map((part) =>
		Math.round(clamp(part) * 255)
			.toString(16)
			.padStart(2, "0"),
	);
	return `#${pairs.join("").toUpperCase()}`;
}

function hueOf([red, green, blue]: Rgb, most: number, spread: number): number {
	if (spread === 0) return 0;
	if (most === red) return (60 * ((green - blue) / spread) + 360) % 360;
	if (most === green) return 60 * ((blue - red) / spread) + 120;
	return 60 * ((red - green) / spread) + 240;
}

/** A colour's hue in degrees, and its saturation and luminance from 0 to 1. */
export function hslOf(colour: Rgb): Hsl {
	const most = Math.max(...colour);
	const spread = most - Math.min(...colour);
	const luminance = most - spread / 2;
	const range = 1 - Math.abs(2 * luminance - 1);
	return [hueOf(colour, most, spread), range === 0 ? 0 : spread / range, luminance];
}

/** The colour with a hue in degrees and a saturation and luminance from 0 to 1. */
export function rgbFromHsl([hue, saturation, luminance]: Hsl): Rgb {
	const reach = saturation * Math.min(luminance, 1 - luminance);
	const channel = (offset: number) => {
		const step = (offset + hue / 30) % 12;
		return luminance - reach * Math.max(-1, Math.min(step - 3, 9 - step, 1));
	};
	return [channel(0), channel(8), channel(4)];
}

/** Changes a colour's hue, saturation or luminance: the part at `part` is multiplied by `factor`, then `offset` is added. */
export function adjustHsl(
	colour: Rgb,
	part: 0 | 1 | 2,
	{ factor = 1, offset = 0 }: { factor?: number; offset?: number },
): Rgb {
	const [hue, saturation, luminance] = hslOf(colour);
	const changed: [number, number, number] = [hue, saturation, luminance];
	const value = changed[part] * factor + offset;
	changed[part] = part === 0 ? ((value % 360) + 360) % 360 : clamp(value);
	return rgbFromHsl(changed);
}

function toLinear(value: number): number {
	return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** How bright a colour looks, from 0 for black to 1 for white. */
export function brightnessOf(colour: Rgb): number {
	const [red = 0, green = 0, blue = 0] = colour.map(toLinear);
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function fromLinear(value: number): number {
	return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}

/** Mixes a colour with white (`towards` 1) or black (0) in linear light, keeping `share` of it, as a:tint and a:shade do. */
export function mixLinear(colour: Rgb, share: number, towards: 0 | 1): Rgb {
	const [red, green, blue] = colour.map((value) =>
		fromLinear(clamp(toLinear(value) * share + towards * (1 - share))),
	);
	return [red ?? 0, green ?? 0, blue ?? 0];
}

/** The colour that a share of one, from 0 to 1, laid over another makes from afar. Both are #RRGGBB. */
export function hexBlend(over: string, under: string, share: number): string {
	const [red, green, blue] = rgbOf(under);
	const [addedRed, addedGreen, addedBlue] = rgbOf(over);
	const part = (below: number, above: number) => below + (above - below) * share;
	return hexOf([part(red, addedRed), part(green, addedGreen), part(blue, addedBlue)]);
}

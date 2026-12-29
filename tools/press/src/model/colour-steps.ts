import { hexOf, rgbOf } from "./colour-maths.ts";
import type { ImageEffects } from "./image-effects.ts";
import type { PictureLook, Recolour } from "./picture-look.ts";

/** How much each of red, green and blue adds to how light a colour is. */
const LIGHTNESS: Triple = [0.2126, 0.7152, 0.0722];

/** The temperature of the light that leaves colours as they are, in kelvin. */
const DAYLIGHT = 6500;

/** The least blue that light is taken to have, so that little of it is not made up for without end. */
const LEAST_LIGHT = 0.2;

/** The most of full contrast that is drawn, as all of it has no slope. */
const MOST_CONTRAST = 0.99;

/** How many values a channel of a pixel has. */
const VALUES = 256;

type Triple = readonly [number, number, number];

/** What a channel makes of a value from 0 to 1. */
type Curve = (value: number) => number;

/** A change of every colour of a picture: each channel mixed anew from red, green and blue, or looked up by its own value. */
type ColourStep =
	| { readonly kind: "mix"; readonly rows: readonly [Triple, Triple, Triple] }
	| { readonly kind: "look-up"; readonly tables: readonly Uint8ClampedArray[] };

function lookUp(...curves: readonly [Curve, Curve, Curve]): ColourStep {
	const tables = curves.map((curve) =>
		Uint8ClampedArray.from({ length: VALUES }, (_, at) => {
			return Math.min(1, Math.max(0, curve(at / (VALUES - 1)))) * (VALUES - 1);
		}),
	);
	return { kind: "look-up", tables };
}

/** The channels with a part of their own colour from 0 for grey to more than 1 for a stronger one. */
function saturated(part: number): ColourStep {
	const row = (own: number): Triple => {
		const [red, green, blue] = LIGHTNESS.map(
			(share, channel) => share * (1 - part) + (channel === own ? part : 0),
		);
		return [red ?? 0, green ?? 0, blue ?? 0];
	};
	return { kind: "mix", rows: [row(0), row(1), row(2)] };
}

const GREY = saturated(0);

/** The colour of light of a temperature, each channel from 0 to 1, by Tanner Helland's fit to that of a black body. */
function lightOf(kelvin: number): Triple {
	const heat = kelvin / 100;
	const isWarm = heat <= 66;
	const red = isWarm ? 255 : 329.698727446 * (heat - 60) ** -0.1332047592;
	const green = isWarm
		? 99.4708025861 * Math.log(heat) - 161.1195681661
		: 288.1221695283 * (heat - 60) ** -0.0755148492;
	const blue = isWarm ? 138.5177312231 * Math.log(heat - 10) - 305.0447927307 : 255;
	const share = (value: number) => Math.min(1, Math.max(LEAST_LIGHT, value / 255));
	return [share(red), share(green), share(blue)];
}

/** Colours as light of a temperature would have to be made up for, as light as before. */
function toned(kelvin: number): ColourStep {
	const [usual, light] = [lightOf(DAYLIGHT), lightOf(kelvin)];
	const [red, green, blue]: Triple = [
		usual[0] / light[0],
		usual[1] / light[1],
		usual[2] / light[2],
	];
	const whole = LIGHTNESS[0] * red + LIGHTNESS[1] * green + LIGHTNESS[2] * blue;
	return {
		kind: "mix",
		rows: [
			[red / whole, 0, 0],
			[0, green / whole, 0],
			[0, 0, blue / whole],
		],
	};
}

/** How a contrast from -1 to 1 spreads the values from the middle. */
function contrasted(contrast: number): Curve {
	const slope = contrast <= 0 ? 1 + contrast : 1 / (1 - Math.min(MOST_CONTRAST, contrast));
	return (value) => (value - 0.5) * slope + 0.5;
}

/** Values nearer to white by a brightness above 0, or to black by one below it. */
function brightened(brightness: number): Curve {
	return (value) => (brightness > 0 ? value + (1 - value) * brightness : value * (1 + brightness));
}

function lit({ brightness, contrast }: ImageEffects): ColourStep {
	const [spread, brighten] = [contrasted(contrast / 100), brightened(brightness / 100)];
	const curve: Curve = (value) => brighten(Math.min(1, Math.max(0, spread(value))));
	return lookUp(curve, curve, curve);
}

function effectSteps(effects: ImageEffects): ColourStep[] {
	const { temperature, saturation, brightness, contrast } = effects;
	return [
		...(temperature === DAYLIGHT ? [] : [toned(temperature)]),
		...(saturation === 100 ? [] : [saturated(saturation / 100)]),
		...(brightness === 0 && contrast === 0 ? [] : [lit(effects)]),
	];
}

/** The shades between two colours by how light a picture is. */
function shaded(dark: string, light: string): ColourStep {
	const [from, to] = [rgbOf(dark), rgbOf(light)];
	const between =
		(channel: 0 | 1 | 2): Curve =>
		(value) =>
			from[channel] + (to[channel] - from[channel]) * value;
	return lookUp(between(0), between(1), between(2));
}

function recolourSteps(recolour: Recolour): ColourStep[] {
	switch (recolour.kind) {
		case "greyscale":
			return [GREY];
		case "black-and-white": {
			const cut: Curve = (value) => (value >= recolour.from ? 1 : 0);
			return [GREY, lookUp(cut, cut, cut)];
		}
		case "light": {
			const spread = contrasted(recolour.contrast);
			// Half of the brightness is added, as Word washes pictures out.
			const curve: Curve = (value) => spread(value) + recolour.brightness / 2;
			return [lookUp(curve, curve, curve)];
		}
		case "shades":
			return [GREY, shaded(recolour.dark, recolour.light)];
	}
}

/** The changes that a look makes to the colours of its picture, one after another. */
export function colourSteps({ effects, hasEffects, recolour }: PictureLook): ColourStep[] {
	return [
		...(hasEffects ? [] : effectSteps(effects)),
		...(recolour === null ? [] : recolourSteps(recolour)),
	];
}

/** Changes the colours of pixels, each given as red, green, blue and opacity. */
export function takeSteps(data: Uint8ClampedArray, steps: readonly ColourStep[]): void {
	for (const step of steps) {
		if (step.kind === "mix") mixColours(data, step.rows);
		else lookUpColours(data, step.tables);
	}
}

function mixColours(data: Uint8ClampedArray, rows: readonly [Triple, Triple, Triple]): void {
	const [forRed, forGreen, forBlue] = rows;
	for (let at = 0; at < data.length; at += 4) {
		const [red = 0, green = 0, blue = 0] = [data[at], data[at + 1], data[at + 2]];
		data[at] = red * forRed[0] + green * forRed[1] + blue * forRed[2];
		data[at + 1] = red * forGreen[0] + green * forGreen[1] + blue * forGreen[2];
		data[at + 2] = red * forBlue[0] + green * forBlue[1] + blue * forBlue[2];
	}
}

function lookUpColours(data: Uint8ClampedArray, tables: readonly Uint8ClampedArray[]): void {
	for (const [channel, table] of tables.entries()) {
		for (let at = channel; at < data.length; at += 4) {
			data[at] = table[data[at] ?? 0] ?? 0;
		}
	}
}

/** A colour as #RRGGBB as a picture with a look shows it. */
export function colourSeen(colour: string, look: PictureLook): string {
	const pixel = Uint8ClampedArray.from([...rgbOf(colour).map((share) => share * 255), 255]);
	takeSteps(pixel, colourSteps(look));
	const [red = 0, green = 0, blue = 0] = pixel;
	return hexOf([red / 255, green / 255, blue / 255]);
}

import { colourInside, type DrawingContext } from "./colour.ts";
import { imageEffectsOf, originalImageId, withImageEffects } from "./image-effects.ts";
import { readTransparency } from "./image-layout.ts";
import { RECOLOUR_ELEMENTS, type Recolour, readRecolour } from "./recolour.ts";
import {
	childElements,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The settings that the effects on an image hold, each in percent but the temperature, which is in kelvin. */
interface Corrections {
	readonly sharpness: number;
	readonly brightness: number;
	readonly contrast: number;
	readonly saturation: number;
	readonly temperature: number;
}

/** How a picture's image is changed as it is drawn. */
export interface ImageAdjustments extends Corrections {
	/** In percent. */
	readonly transparency: number;
	readonly recolour: Recolour | null;
	/** The colour of the image that is transparent wherever it appears, as #RRGGBB, or null for none. */
	readonly clearColour: string | null;
	/** Whether the image as it is stored shows its corrections already. */
	readonly isCorrected: boolean;
}

/** An image as it is. */
export const NO_ADJUSTMENTS: ImageAdjustments = {
	sharpness: 0,
	brightness: 0,
	contrast: 0,
	saturation: 100,
	temperature: 6500,
	transparency: 0,
	recolour: null,
	clearColour: null,
	isCorrected: false,
};

export type AdjustmentRange = { readonly least: number; readonly most: number };

const SHIFT: AdjustmentRange = { least: -100, most: 100 };

/** The values that each setting takes. */
export const ADJUSTMENT_RANGES = {
	sharpness: SHIFT,
	brightness: SHIFT,
	contrast: SHIFT,
	saturation: { least: 0, most: 400 },
	temperature: { least: 1500, most: 11_500 },
	transparency: { least: 0, most: 100 },
} as const satisfies Readonly<Record<string, AdjustmentRange>>;

/** Where files keep each setting, in the order that the effects are written in. */
const EFFECTS: readonly {
	readonly setting: keyof Corrections;
	readonly name: string;
	readonly attribute: string;
	/** What one of the setting's units is in files. */
	readonly units: number;
}[] = [
	{ setting: "sharpness", name: "a14:sharpenSoften", attribute: "amount", units: 1000 },
	{ setting: "temperature", name: "a14:colorTemperature", attribute: "colorTemp", units: 1 },
	{ setting: "saturation", name: "a14:saturation", attribute: "sat", units: 1000 },
	{ setting: "brightness", name: "a14:brightnessContrast", attribute: "bright", units: 1000 },
	{ setting: "contrast", name: "a14:brightnessContrast", attribute: "contrast", units: 1000 },
];

const CLEAR = "a:clrChange";

function readCorrections(blip: XmlElement | undefined): Corrections {
	const effects = imageEffectsOf(blip);
	const values = EFFECTS.map(({ setting, name, attribute, units }) => {
		const effect = effects.find((each) => each.name === name);
		const value = numberAttribute(effect, attribute, NO_ADJUSTMENTS[setting] * units) / units;
		const { least, most } = ADJUSTMENT_RANGES[setting];
		return [setting, Math.max(least, Math.min(most, value))];
	});
	return { ...NO_ADJUSTMENTS, ...Object.fromEntries(values) };
}

/** The colour that an a:blip makes transparent. A change to another colour is none that Slides draws. */
function readClearColour(blip: XmlElement | undefined, context: DrawingContext): string | null {
	const from = colourInside(findChild(blip, `${CLEAR}/a:clrFrom`), context);
	const to = colourInside(findChild(blip, `${CLEAR}/a:clrTo`), context);
	return to?.transparency === 100 ? (from?.hex ?? null) : null;
}

/** How the image of a picture's p:blipFill is changed. */
export function readImageAdjustments(
	fill: XmlElement | undefined,
	context: DrawingContext,
): ImageAdjustments {
	if (fill === undefined) return NO_ADJUSTMENTS;
	const blip = findChild(fill, "a:blip");
	return {
		...readCorrections(blip),
		transparency: readTransparency(fill),
		recolour: readRecolour(blip, context),
		clearColour: readClearColour(blip, context),
		isCorrected: originalImageId(blip) !== undefined,
	};
}

/** The effects that hold some corrections, without those that leave the image as it is. */
function correctionElements(corrections: Corrections): XmlElement[] {
	const attributes = new Map<string, Record<string, number>>();
	for (const { setting, name, attribute, units } of EFFECTS) {
		const value = corrections[setting];
		if (value === NO_ADJUSTMENTS[setting]) continue;
		attributes.set(name, { ...attributes.get(name), [attribute]: Math.round(value * units) });
	}
	return [...attributes].map(([name, given]) => element(name, given));
}

/** An a:blip with some corrections changed. Artistic effects and the other corrections stay. */
export function withCorrections(blip: XmlElement, given: Partial<Corrections>): XmlElement {
	const own = new Set(EFFECTS.map(({ name }) => name));
	const others = imageEffectsOf(blip).filter(({ name }) => !own.has(name));
	const corrections = correctionElements({ ...readCorrections(blip), ...given });
	return withImageEffects(blip, [...others, ...corrections]);
}

/** An a:blip with `added` in place of its children named in `replaced`: first the colour made transparent, which is one of the image's own, then the recolour. */
function withBlipChildren(
	blip: XmlElement,
	replaced: readonly string[],
	added: readonly XmlElement[],
): XmlElement {
	const kept = childElements(blip).filter(({ name }) => !replaced.includes(name));
	const clears = kept.filter(({ name }) => name === CLEAR);
	const others = kept.filter(({ name }) => name !== CLEAR);
	return withChildren(blip, [...clears, ...added, ...others]);
}

/** An a:blip recoloured by an element such as a:grayscl, or for null by none. */
export function withRecolour(blip: XmlElement, recolour: XmlElement | null): XmlElement {
	return withBlipChildren(blip, RECOLOUR_ELEMENTS, recolour === null ? [] : [recolour]);
}

/** An a:blip with a colour, #RRGGBB, made transparent wherever its image has it. */
export function withClearColour(blip: XmlElement, hex: string): XmlElement {
	const val = hex.slice(1);
	const change = element(CLEAR, {}, [
		element("a:clrFrom", {}, [element("a:srgbClr", { val })]),
		element("a:clrTo", {}, [element("a:srgbClr", { val }, [element("a:alpha", { val: 0 })])]),
	]);
	return withBlipChildren(blip, [CLEAR], [change]);
}

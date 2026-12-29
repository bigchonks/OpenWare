import {
	childElements,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The effect that tells that the background of an image was removed. */
export const BACKGROUND_REMOVAL = "a14:backgroundRemoval";

/** What an a:blip's extension holds the corrections and artistic effects of its image in. */
export const IMAGE_EFFECTS = "a14:imgProps";

const EXTENSION = "{BEBA8EAE-BF5A-486C-A8C5-ECC9F3942E4B}";
const NAMESPACE = "http://schemas.microsoft.com/office/drawing/2010/main";

/** The corrections of a picture and its colours: in percent, and its temperature in kelvin. */
export interface ImageEffects {
	readonly sharpness: number;
	readonly temperature: number;
	readonly saturation: number;
	readonly brightness: number;
	readonly contrast: number;
}

export type ImageEffect = keyof ImageEffects;

/** The effects of a picture that shows as its file has it. */
export const NO_EFFECTS: ImageEffects = {
	sharpness: 0,
	temperature: 6500,
	saturation: 100,
	brightness: 0,
	contrast: 0,
};

/** The least and the most of each effect. */
export const EFFECT_RANGES: Readonly<Record<ImageEffect, readonly [number, number]>> = {
	sharpness: [-100, 100],
	temperature: [1500, 11500],
	saturation: [0, 400],
	brightness: [-100, 100],
	contrast: [-100, 100],
};

/** The units of a percent in a file. */
const PERCENT = 1000;

/** The element and the attribute that hold each effect, in the order that files have them, and the units they count in. */
const WRITTEN: readonly {
	readonly effect: ImageEffect;
	readonly name: string;
	readonly attribute: string;
	readonly units: number;
}[] = [
	{ effect: "sharpness", name: "a14:sharpenSoften", attribute: "amount", units: PERCENT },
	{ effect: "temperature", name: "a14:colorTemperature", attribute: "colorTemp", units: 1 },
	{ effect: "saturation", name: "a14:saturation", attribute: "sat", units: PERCENT },
	{ effect: "brightness", name: "a14:brightnessContrast", attribute: "bright", units: PERCENT },
	{ effect: "contrast", name: "a14:brightnessContrast", attribute: "contrast", units: PERCENT },
];

const NAMES = [...new Set(WRITTEN.map(({ name }) => name))];

/** The extensions of an a:blip, each an a:ext. */
export function extensionsOf(blip: XmlElement | undefined): XmlElement[] {
	return childrenNamed(findChild(blip, "a:extLst"), "a:ext");
}

function holdsEffects(extension: XmlElement): boolean {
	return findChild(extension, IMAGE_EFFECTS) !== undefined;
}

/** The effects of an image, and the id of the relationship to the image as it was without them. */
interface ImageLayer {
	readonly original: string | undefined;
	/** Their elements, such as a14:saturation. */
	readonly effects: readonly XmlElement[];
}

/** The a14:imgLayer that lists the effects of an a:blip's image. */
function layerOf(blip: XmlElement | undefined): XmlElement | undefined {
	return findChild(extensionsOf(blip).find(holdsEffects), `${IMAGE_EFFECTS}/a14:imgLayer`);
}

/** The elements of the effects of an a:blip's image, such as a14:saturation. */
function effectElements(blip: XmlElement | undefined): XmlElement[] {
	return childrenNamed(layerOf(blip), "a14:imgEffect").flatMap(childElements);
}

/** The effects of an a:blip's image, and the image that has none of them: its own where the file tells no other. */
export function readLayer(blip: XmlElement): ImageLayer {
	const original = layerOf(blip)?.attributes["r:embed"] ?? blip.attributes["r:embed"];
	return { original, effects: effectElements(blip) };
}

/** The effects of an a:blip's image that Press draws. */
export function readEffects(blip: XmlElement | undefined): ImageEffects {
	const elements = effectElements(blip);
	const read = WRITTEN.map(({ effect, name, attribute, units }) => {
		const own = elements.find((each) => each.name === name);
		const [least, most] = EFFECT_RANGES[effect];
		const value = numberAttribute(own, attribute, NO_EFFECTS[effect] * units) / units;
		return [effect, Math.min(most, Math.max(least, value))] as const;
	});
	return { ...NO_EFFECTS, ...Object.fromEntries(read) };
}

/** Whether an a:blip's image shows its effects already, as other word processors store it beside the picture without them. */
export function showsEffects(blip: XmlElement | undefined): boolean {
	const original = layerOf(blip)?.attributes["r:embed"];
	return original !== undefined && original !== blip?.attributes["r:embed"];
}

/** The elements that hold effects, without those that change nothing. */
function writtenEffects(effects: ImageEffects): XmlElement[] {
	return NAMES.flatMap((name) => {
		const changed = WRITTEN.filter(
			(each) => each.name === name && effects[each.effect] !== NO_EFFECTS[each.effect],
		);
		const attributes = changed.map(({ effect, attribute, units }) => [
			attribute,
			Math.round(effects[effect] * units),
		]);
		return changed.length === 0 ? [] : [element(name, Object.fromEntries(attributes))];
	});
}

/** An a:blip whose image has other extensions. */
export function withExtensions(blip: XmlElement, extensions: readonly XmlElement[]): XmlElement {
	const others = childElements(blip).filter(({ name }) => name !== "a:extLst");
	const list = extensions.length === 0 ? [] : [element("a:extLst", {}, extensions)];
	return withChildren(blip, [...others, ...list]);
}

/** An a:blip whose image has the effects of a layer alone. */
export function withLayer(blip: XmlElement, { original, effects }: ImageLayer): XmlElement {
	const others = extensionsOf(blip).filter((each) => !holdsEffects(each));
	if (effects.length === 0) return withExtensions(blip, others);
	const layer = element(
		"a14:imgLayer",
		{ "r:embed": original },
		effects.map((each) => element("a14:imgEffect", {}, [each])),
	);
	const own = element("a:ext", { uri: EXTENSION }, [
		element(IMAGE_EFFECTS, { "xmlns:a14": NAMESPACE }, [layer]),
	]);
	return withExtensions(blip, [own, ...others]);
}

/** An a:blip whose image has these effects after those of a layer that Press does not draw, such as artistic ones. */
export function withEffects(
	blip: XmlElement,
	effects: ImageEffects,
	{ original, effects: before }: ImageLayer,
): XmlElement {
	const kept = before.filter(({ name }) => !NAMES.includes(name));
	return withLayer(blip, { original, effects: [...kept, ...writtenEffects(effects)] });
}

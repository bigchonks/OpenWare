import {
	childElements,
	childrenNamed,
	element,
	findChild,
	withChildren,
	type XmlElement,
} from "./xml.ts";

// What an a:blip's extension holds the corrections and artistic effects of its image in.

const NAMESPACE = "http://schemas.microsoft.com/office/drawing/2010/main";
const EXTENSION = "{BEBA8EAE-BF5A-486C-A8C5-ECC9F3942E4B}";
const PROPERTIES = "a14:imgProps";
const LAYER = "a14:imgLayer";
const EFFECT = "a14:imgEffect";

function extensionsOf(blip: XmlElement | undefined): XmlElement[] {
	return childrenNamed(findChild(blip, "a:extLst"), "a:ext");
}

function layerOf(blip: XmlElement | undefined): XmlElement | undefined {
	const layers = extensionsOf(blip).map((each) => findChild(each, `${PROPERTIES}/${LAYER}`));
	return layers.find((layer) => layer !== undefined);
}

/** The effects on the image of an a:blip, such as a14:saturation, in the order they are given. */
export function imageEffectsOf(blip: XmlElement | undefined): XmlElement[] {
	return childrenNamed(layerOf(blip), EFFECT).flatMap(childElements);
}

/** The relationship to the image as it was before its effects, for an a:blip whose own image shows them already, as PowerPoint writes it. Undefined for any other. */
export function originalImageId(blip: XmlElement | undefined): string | undefined {
	const original = layerOf(blip)?.attributes["r:embed"];
	return original === blip?.attributes["r:embed"] ? undefined : original;
}

function effectsExtension(blip: XmlElement, effects: readonly XmlElement[]): XmlElement {
	const listed = effects.map((effect) => element(EFFECT, {}, [effect]));
	const layer = element(LAYER, { "r:embed": blip.attributes["r:embed"] }, listed);
	const properties = element(PROPERTIES, { "xmlns:a14": NAMESPACE }, [layer]);
	return element("a:ext", { uri: EXTENSION }, [properties]);
}

/** An a:blip with `effects` as the ones on its image, in place of those it had. */
export function withImageEffects(blip: XmlElement, effects: readonly XmlElement[]): XmlElement {
	const others = extensionsOf(blip).filter((each) => findChild(each, PROPERTIES) === undefined);
	const added = effects.length === 0 ? [] : [effectsExtension(blip, effects)];
	const extensions = [...added, ...others];
	const kept = childElements(blip).filter(({ name }) => name !== "a:extLst");
	const list = extensions.length === 0 ? [] : [element("a:extLst", {}, extensions)];
	return withChildren(blip, [...kept, ...list]);
}

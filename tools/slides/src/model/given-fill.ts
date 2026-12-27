import { addReadyPicture } from "./add-ready-picture.ts";
import { givenChoice, optionalFlag } from "./arguments.ts";
import { changeEach } from "./change-objects.ts";
import { PICTURES } from "./choose-pictures.ts";
import type { Arguments } from "./command.ts";
import { currentSlide, documentPackage } from "./document.ts";
import { fillColour } from "./fill-colour.ts";
import { changedLayout, givenLayout } from "./given-layout.ts";
import { gradientVariation, VARIATION_NAMES } from "./gradient-variations.ts";
import { type LayoutChoice, USUAL_TILE, withImageLayout } from "./image-layout.ts";
import type { DrawnObject } from "./objects.ts";
import { pictureArgument } from "./picture-file.ts";
import { type ReadyPicture, readyPicture } from "./ready-picture.ts";
import { TEXTURE_NAMES, textureFile } from "./textures.ts";
import { element, type XmlElement } from "./xml.ts";

/** What takes a gradient away again, beside the variations. */
const NO_GRADIENT = "No Gradient";

/** What a command fills: the objects, and how the element of each takes a fill. */
export interface FillTarget {
	objects(): readonly DrawnObject[];
	withFill(source: XmlElement, fill: XmlElement): XmlElement;
}

/** Fills with the variation of its own colour that the argument `name` names, or takes a gradient back to its colour. Throws when it names none. */
export function fillWithVariation(target: FillTarget, args: Arguments, name: string): void {
	const variation = givenChoice(args, name, [...VARIATION_NAMES, NO_GRADIENT]);
	const isDark = optionalFlag(args, "dark") ?? false;
	changeEach(target.objects(), (source, { fill }) => {
		const colour = fillColour(fill);
		if (variation !== NO_GRADIENT) {
			return target.withFill(source, gradientVariation(colour, variation, isDark));
		}
		if (fill.kind !== "gradient") return source;
		return target.withFill(source, element("a:solidFill", {}, [colour]));
	});
}

/** How a picture fills what it is given to: all of it once, as opaque as it is. */
const NEW_LAYOUT: LayoutChoice = { transparency: 0, tile: null, turns: true };

/** A picture that fills something, and how it lies there. */
export interface FillPicture {
	readonly picture: ReadyPicture;
	readonly layout: LayoutChoice;
}

/** The picture that the argument files holds, lying as the arguments say. Throws when there is none that can be read. */
export async function givenPicture(args: Arguments): Promise<FillPicture> {
	const layout = changedLayout(NEW_LAYOUT, givenLayout(args));
	const picture = await readyPicture(pictureArgument(args, "problem.picture", PICTURES));
	return { picture, layout };
}

/** The tiles of the texture that the argument texture names. Throws when it names none. */
export async function givenTexture(args: Arguments): Promise<FillPicture> {
	const name = givenChoice(args, "texture", TEXTURE_NAMES);
	const picture = await readyPicture({
		file: { name: `${name}.png`, bytes: textureFile(name) },
		type: { extension: ".png", mediaType: "image/png" },
	});
	return { picture, layout: { ...NEW_LAYOUT, tile: USUAL_TILE } };
}

/** Fills with a picture that the presentation is given. */
export function fillWithImage(target: FillTarget, { picture, layout }: FillPicture): void {
	const [pack, slide, objects] = [documentPackage(), currentSlide(), target.objects()];
	if (pack === null || slide === undefined || objects.length === 0) return;
	const added = addReadyPicture(pack, slide.path, picture);
	const fill = withImageLayout(element("a:blipFill", { dpi: 0 }, [added.blip]), layout);
	changeEach(objects, (source) => target.withFill(source, fill), added.pack);
}

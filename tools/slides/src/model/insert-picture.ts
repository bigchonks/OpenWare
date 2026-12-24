import { addObject } from "./add-object.ts";
import { addReadyPicture } from "./add-ready-picture.ts";
import { currentSlide, documentPackage, presentation } from "./document.ts";
import { pictureElement } from "./drawn-shape.ts";
import type { ReadyPicture } from "./ready-picture.ts";
import { galleryShape } from "./shape-gallery.ts";

/** What a new picture is called before its number. */
export const PICTURE_NAME = "Picture";

/** Puts a picture in the middle of the current slide, in front of the others: at its own size, or as large as fits. Selects it alone, and gives its name. */
export function insertPicture(picture: ReadyPicture): string | undefined {
	const [pack, slide, open] = [documentPackage(), currentSlide(), presentation()];
	if (pack === null || slide === undefined || open === null) return undefined;
	const { size } = picture;
	const scale = Math.min(1, open.size.width / size.width, open.size.height / size.height);
	const [width, height] = [size.width * scale, size.height * scale];
	const frame = {
		left: (open.size.width - width) / 2,
		top: (open.size.height - height) / 2,
		width,
		height,
		flipH: false,
		flipV: false,
	};
	const added = addReadyPicture(pack, slide.path, picture);
	return addObject(
		PICTURE_NAME,
		(identity) => pictureElement({ identity, shape: galleryShape("rectangle"), frame }, added.blip),
		false,
		added.pack,
	);
}

import { blipElement } from "./blip.ts";
import type { OfficePackage } from "./package.ts";
import { addPicture } from "./picture-file.ts";
import type { PictureType } from "./picture-type.ts";
import type { ReadyPicture } from "./ready-picture.ts";
import type { XmlElement } from "./xml.ts";

/** The kind of the copies that SVG pictures are stored with. */
const PNG: PictureType = { extension: ".png", mediaType: "image/png" };

/** Adds a picture that is ready, with its copy if it has one, for the slide at `slide`. Gives the a:blip that shows it there. */
export function addReadyPicture(
	pack: OfficePackage,
	slide: string,
	{ file, copy }: ReadyPicture,
): { pack: OfficePackage; blip: XmlElement } {
	if (copy === undefined) {
		const added = addPicture(pack, slide, file);
		return { pack: added.pack, blip: blipElement(added.id) };
	}
	const image = { file: { ...file.file, bytes: copy }, type: PNG };
	const copied = addPicture(pack, slide, image);
	const drawing = addPicture(copied.pack, slide, file);
	return { pack: drawing.pack, blip: blipElement(copied.id, drawing.id) };
}

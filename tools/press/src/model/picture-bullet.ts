import { ensurePart } from "./ensure-part.ts";
import { freeListId, withListElement } from "./new-list.ts";
import { MOST_RATIO } from "./numbering.ts";
import { type OfficePackage, readPart, withPart, withPicture } from "./package.ts";
import type { PictureInfo } from "./picture-file.ts";
import { element } from "./xml.ts";

const VML = "urn:schemas-microsoft-com:vml";
const OFFICE = "urn:schemas-microsoft-com:office:office";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** How high the shape of a picture bullet is written, in points; it is drawn as high as the text. */
const WRITTEN_HEIGHT = 12;

/** The package with a picture that lists can have as their bullet, and its w:numPicBulletId. */
export function addPictureBullet(
	pack: OfficePackage,
	main: string,
	picture: PictureInfo & { readonly bytes: Uint8Array },
): { readonly pack: OfficePackage; readonly id: string } {
	const { pack: holder, path } = ensurePart(pack, main, "numbering");
	const { pack: shown, id: relation } = withPicture(holder, path, picture);
	const root = readPart(shown, path);
	const kind = { name: "w:numPicBullet", attribute: "w:numPicBulletId", from: 0 };
	const id = String(freeListId(root, kind));
	const ratio = Math.max(1 / MOST_RATIO, Math.min(MOST_RATIO, picture.width / picture.height));
	const width = ratio * WRITTEN_HEIGHT;
	const shape = {
		id: `_x0000_i${id}`,
		style: `width:${width.toFixed(2)}pt;height:${WRITTEN_HEIGHT}pt`,
		"o:bullet": "t",
	};
	const prefixes = { "xmlns:v": VML, "xmlns:o": OFFICE, "xmlns:r": RELATIONSHIPS };
	const bullet = element("w:numPicBullet", { "w:numPicBulletId": id }, [
		element("w:pict", prefixes, [
			element("v:shape", shape, [element("v:imagedata", { "r:id": relation, "o:title": "" })]),
		]),
	]);
	return { pack: withPart(shown, path, withListElement(root, bullet)), id };
}

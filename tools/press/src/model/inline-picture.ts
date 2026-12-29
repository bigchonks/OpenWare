import { withFrameLock, withGraphicLock } from "./aspect-lock.ts";
import { drawingUnits, type ObjectIdentity } from "./floating-object.ts";
import { element, type XmlElement } from "./xml.ts";

const PLACED = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PICTURE = "http://schemas.openxmlformats.org/drawingml/2006/picture";

/** A picture to put in line with text. */
export interface InlinePicture {
	readonly identity: Pick<ObjectIdentity, "id" | "name">;
	/** The a:blip that shows its image. */
	readonly blip: XmlElement;
	/** Its size in points. */
	readonly width: number;
	readonly height: number;
}

/** The a:prstGeom of a picture in the outline of a preset shape. */
export function presetGeometry(preset: string): XmlElement {
	return element("a:prstGeom", { prst: preset }, [element("a:avLst")]);
}

/** The pic:pic that draws a picture. */
function pictureElement({ identity, blip, width, height }: InlinePicture): XmlElement {
	const { id, name } = identity;
	const extent = { cx: drawingUnits(width), cy: drawingUnits(height) };
	const frame = element("a:xfrm", {}, [element("a:off", { x: 0, y: 0 }), element("a:ext", extent)]);
	return element("pic:pic", { "xmlns:pic": PICTURE }, [
		element("pic:nvPicPr", {}, [element("pic:cNvPr", { id, name }), element("pic:cNvPicPr")]),
		element("pic:blipFill", {}, [blip, element("a:stretch", {}, [element("a:fillRect")])]),
		element("pic:spPr", {}, [frame, presetGeometry("rect")]),
	]);
}

/** The w:drawing of a picture in line with text, which keeps its proportions. */
export function inlinePicture(picture: InlinePicture): XmlElement {
	const { identity, width, height } = picture;
	const { id, name } = identity;
	const drawn = withGraphicLock(pictureElement(picture), true);
	const inline = element(
		"wp:inline",
		{ "xmlns:wp": PLACED, distT: 0, distB: 0, distL: 0, distR: 0 },
		[
			element("wp:extent", { cx: drawingUnits(width), cy: drawingUnits(height) }),
			element("wp:effectExtent", { l: 0, t: 0, r: 0, b: 0 }),
			element("wp:docPr", { id, name }),
			element("a:graphic", { "xmlns:a": DRAWING }, [
				element("a:graphicData", { uri: PICTURE }, [drawn]),
			]),
		],
	);
	return element("w:drawing", {}, [withFrameLock(inline, true)]);
}

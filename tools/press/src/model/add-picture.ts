import { type OfficePackage, withPicture } from "./package.ts";
import type { ReadyPicture } from "./ready-picture.ts";
import { element, type XmlElement } from "./xml.ts";

const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SVG_NAMESPACE = "http://schemas.microsoft.com/office/drawing/2016/SVG/main";
const SVG_EXTENSION = "{96DAC541-7B7A-43D3-8B79-37D633B846F1}";

/** A package that holds a picture, and the a:blip that shows it. */
interface AddedPicture {
	readonly pack: OfficePackage;
	readonly blip: XmlElement;
}

function embedded(id: string): Record<string, string> {
	return { "xmlns:r": RELATIONSHIPS, "r:embed": id };
}

/** Adds an SVG picture after its copy, which the programs that do not draw SVG show. */
function addVector(
	pack: OfficePackage,
	part: string,
	picture: ReadyPicture,
	copy: Uint8Array,
): AddedPicture {
	const first = withPicture(pack, part, { extension: "png", type: "image/png", bytes: copy });
	const second = withPicture(first.pack, part, picture);
	const vector = element("asvg:svgBlip", {
		"xmlns:asvg": SVG_NAMESPACE,
		...embedded(second.id),
	});
	const extension = element("a:ext", { uri: SVG_EXTENSION }, [vector]);
	const blip = element("a:blip", embedded(first.id), [element("a:extLst", {}, [extension])]);
	return { pack: second.pack, blip };
}

/** Adds a picture to a package for the text in one of its parts. */
export function addPicture(pack: OfficePackage, part: string, picture: ReadyPicture): AddedPicture {
	if (picture.copy !== undefined) return addVector(pack, part, picture, picture.copy);
	const added = withPicture(pack, part, picture);
	return { pack: added.pack, blip: element("a:blip", embedded(added.id)) };
}

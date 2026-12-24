import { childElements, element, findChild, type XmlElement } from "./xml.ts";

const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SVG_NAMESPACE = "http://schemas.microsoft.com/office/drawing/2016/SVG/main";
const SVG_EXTENSION = "{96DAC541-7B7A-43D3-8B79-37D633B846F1}";
const SVG_BLIP = "asvg:svgBlip";

/** The a:blip showing the image that its part has the relationship `image` to. `svg` is the relationship to the SVG picture that programs which draw SVG show instead. */
export function blipElement(image: string, svg?: string): XmlElement {
	const embedded = (id: string) => ({ "xmlns:r": RELATIONSHIPS, "r:embed": id });
	if (svg === undefined) return element("a:blip", embedded(image));
	const drawing = element(SVG_BLIP, { "xmlns:asvg": SVG_NAMESPACE, ...embedded(svg) });
	return element("a:blip", embedded(image), [
		element("a:extLst", {}, [element("a:ext", { uri: SVG_EXTENSION }, [drawing])]),
	]);
}

/** The relationships to the images that an a:blip shows, the best one first: its SVG picture, then the image that every program draws. */
export function blipImages(blip: XmlElement | undefined): string[] {
	const extensions = childElements(findChild(blip, "a:extLst"));
	const drawings = extensions.map((each) => findChild(each, SVG_BLIP));
	return [...drawings, blip].flatMap((each) => each?.attributes["r:embed"] ?? []);
}

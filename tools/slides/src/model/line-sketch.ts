import { childElements, childrenNamed, element, findChild, type XmlElement } from "./xml.ts";

/** The extension of a:ln that PowerPoint keeps a line's sketched style in. */
const EXTENSION = "{C807C97D-BFC1-408E-A445-0C87EB9F89A2}";
const NAMESPACE = "http://schemas.microsoft.com/office/drawing/2018/sketchyshapes";

/** The style of a line that is not sketched. */
const PLAIN = "lineSketchNone";

/** The number that a sketched line's shake starts from. Any will do, as each line is drawn by itself. */
const SEED = 1_219_033_472;

function localName({ name }: XmlElement): string {
	return name.slice(name.indexOf(":") + 1);
}

/** The first element directly inside `parent` with a name, whatever its prefix. */
function childOfName(parent: XmlElement | undefined, name: string): XmlElement | undefined {
	return childElements(parent).find((each) => localName(each) === name);
}

function isSketch(extension: XmlElement): boolean {
	return extension.attributes.uri?.toUpperCase() === EXTENSION;
}

/** The sketched style that an a:ln gives, such as lineSketchFreehand. */
export function sketchOf(line: XmlElement | undefined): string {
	const extension = childrenNamed(findChild(line, "a:extLst"), "a:ext").find(isSketch);
	const type = childOfName(childOfName(extension, "lineSketchStyleProps"), "type");
	const [style] = childElements(type);
	return style === undefined ? PLAIN : localName(style);
}

/** The a:extLst of an a:ln with a sketched style for a shape of `geometry`, or none when that leaves it empty. */
export function sketchExtensions(
	line: XmlElement,
	sketch: string,
	geometry: XmlElement,
): XmlElement[] {
	const others = childElements(findChild(line, "a:extLst")).filter((each) => !isSketch(each));
	const style = element("ask:lineSketchStyleProps", { "xmlns:ask": NAMESPACE, sd: SEED }, [
		geometry,
		element("ask:type", {}, [element(`ask:${sketch}`)]),
	]);
	const own = sketch === PLAIN ? [] : [element("a:ext", { uri: EXTENSION }, [style])];
	const extensions = [...others, ...own];
	return extensions.length === 0 ? [] : [element("a:extLst", {}, extensions)];
}

import { LINES } from "./line-outlines.ts";
import type { DrawnObject } from "./objects.ts";
import { galleryShape, shapeWithPreset } from "./shape-gallery.ts";
import { childrenNamed, findChild, type XmlElement } from "./xml.ts";

/** Whether a preset geometry is a line or lines around a space, such as a bracket. */
function isOpenPreset(preset: string): boolean {
	const id = shapeWithPreset(preset);
	return Object.hasOwn(LINES, preset) || (id !== undefined && galleryShape(id).isOpen === true);
}

/** Whether none of the paths of an a:custGeom closes. */
function hasOpenPaths(custom: XmlElement): boolean {
	const paths = childrenNamed(findChild(custom, "a:pathLst"), "a:path");
	return paths.every((path) => findChild(path, "a:close") === undefined);
}

/** Whether an object is a line, a connector or an open path, whose ends can have arrows. */
export function takesArrows({ kind, source, geometry }: DrawnObject): boolean {
	if (kind === "connector") return true;
	const custom = findChild(source, "p:spPr/a:custGeom");
	return custom === undefined ? isOpenPreset(geometry.preset) : hasOpenPaths(custom);
}

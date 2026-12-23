import { type OfficePackage, readPart, withPart } from "./package.ts";
import { readPresentation } from "./presentation.ts";
import { plainText } from "./text.ts";
import { withoutElements } from "./xml.ts";

/** The presentation without the text box named `name` of the slide at `path`, if that box is there and empty. A box in a group stays. */
export function withoutEmptyTextBox(
	pack: OfficePackage,
	path: string,
	name: string,
): OfficePackage {
	const slide = readPresentation(pack).slides.find((each) => each.path === path);
	const box = slide?.objects.find((object) => object.name === name);
	if (box?.kind !== "text-box" || plainText(box.text) !== "") return pack;
	const root = withoutElements(readPart(pack, path), (each) => each === box.source);
	return withPart(pack, path, root);
}

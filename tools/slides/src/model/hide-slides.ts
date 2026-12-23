import { type OfficePackage, readPart, withPart } from "./package.ts";

/** The package with the slides at `paths` hidden from the show, or shown in it again. */
export function hideSlides(
	start: OfficePackage,
	paths: readonly string[],
	isHidden: boolean,
): OfficePackage {
	let pack = start;
	for (const path of paths) {
		const root = readPart(pack, path);
		const { show: _, ...others } = root.attributes;
		const attributes = isHidden ? { ...others, show: "0" } : others;
		pack = withPart(pack, path, { ...root, attributes });
	}
	return pack;
}

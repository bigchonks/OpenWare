import { everyObject } from "./object-selection.ts";
import type { OfficePackage } from "./package.ts";
import { identityOf } from "./placeholder.ts";
import { readPresentation } from "./presentation.ts";
import type { XmlElement } from "./xml.ts";

/** The names that the objects with the elements `sources` have on the slide at `path` of `pack`. Objects that share a name in the file are told apart by their order, so a change of it can change them. */
export function namesOf(
	pack: OfficePackage,
	path: string,
	sources: readonly XmlElement[],
): Set<string> {
	const identities = new Set(sources.map(identityOf));
	const slide = readPresentation(pack).slides.find((each) => each.path === path);
	const found = everyObject(slide?.objects ?? []).filter(({ source }) =>
		identities.has(identityOf(source)),
	);
	return new Set(found.map(({ name }) => name));
}

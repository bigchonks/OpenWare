import { type OfficePackage, readPart, relationshipsOf } from "./package.ts";
import { mainPart } from "./presentation.ts";
import { childrenNamed, findChild } from "./xml.ts";

/** A show of chosen slides in an order of its own. */
interface CustomShow {
	readonly name: string;
	/** The paths of its slides, in its order. It may hold a slide several times. */
	readonly slides: readonly string[];
}

/** The custom shows that a presentation defines. */
export function customShows(pack: OfficePackage): CustomShow[] {
	const path = mainPart(pack);
	const targets = new Map(relationshipsOf(pack, path).map(({ id, target }) => [id, target]));
	const list = findChild(readPart(pack, path), "p:custShowLst");
	return childrenNamed(list, "p:custShow").map((show) => ({
		name: show.attributes.name ?? "",
		slides: childrenNamed(findChild(show, "p:sldLst"), "p:sld").flatMap(
			({ attributes }) => targets.get(attributes["r:id"] ?? "") ?? [],
		),
	}));
}

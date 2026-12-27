import { copyRelated } from "./copy-related.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { transitionHolder, withHolder } from "./transition.ts";

/** The package with the slides at `paths` having the transition of the slide at `source`, with its sound and when the show goes on. */
export function copyTransition(
	start: OfficePackage,
	source: string,
	paths: readonly string[],
): OfficePackage {
	const holder = transitionHolder(readPart(start, source));
	const origin = { pack: start, isSame: true, path: source };
	return paths.reduce((pack, path) => {
		const copied = copyRelated(pack, path, origin, holder === undefined ? [] : [holder]);
		const root = readPart(copied.pack, path);
		const changed = withHolder(root, copied.elements[0]);
		return changed === root ? pack : withPart(copied.pack, path, changed);
	}, start);
}

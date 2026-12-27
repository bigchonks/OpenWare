import { type OfficePackage, readPart, withPart } from "./package.ts";
import { type SlideTransition, withTransition } from "./transition.ts";

/** The package with the slide at `path` having a transition in place of its own, or `pack` itself when that is the same. */
export function changeTransition(
	pack: OfficePackage,
	path: string,
	transition: SlideTransition,
): OfficePackage {
	const root = readPart(pack, path);
	const changed = withTransition(root, transition);
	return changed === root ? pack : withPart(pack, path, changed);
}

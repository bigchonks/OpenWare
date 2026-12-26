import { findPart, type OfficePackage, relatedPart, withPart } from "./package.ts";
import { readPresentation } from "./presentation.ts";
import { withCurrentDates } from "./text-field.ts";

/** The package with the date fields of its slides and notes pages showing the date now. */
export function withDatesNow(pack: OfficePackage): OfficePackage {
	const paths = readPresentation(pack).slides.flatMap(({ path }) => {
		const notes = relatedPart(pack, path, "notesSlide");
		return notes === undefined ? [path] : [path, notes];
	});
	return paths.reduce((current, path) => {
		const root = findPart(current, path);
		if (root === undefined) return current;
		const changed = withCurrentDates(root);
		return changed === root ? current : withPart(current, path, changed);
	}, pack);
}

import { type SharedDocument, takeInChanges } from "../../model/document.ts";
import { savedHiddenSpelling, setIsSpellingHidden } from "../../model/hidden-spelling.ts";
import { openDocument } from "../../model/open-document.ts";
import { savedStyleOptions, setStyleOptions } from "../../model/style-options.ts";
import { takingIn } from "../../model/taking-in.ts";
import { savedTracking, setIsTracking } from "../../model/tracking.ts";

/**
 * Shows the document as other people changed it. The settings that everyone shares, such as whether
 * changes are tracked, become those that the document tells; what one looks at stays as it was.
 */
export function takeInDocument(changed: SharedDocument): void {
	const { pack } = changed;
	const { main } = openDocument(pack);
	takingIn(() => {
		setIsTracking(savedTracking(pack, main));
		setStyleOptions(savedStyleOptions(pack, main));
		setIsSpellingHidden(savedHiddenSpelling(pack, main));
		takeInChanges(changed);
	});
}

import { withChangeIds } from "./change-ids.ts";
import { currentDocument } from "./document.ts";
import { withDropCapsSplit } from "./drop-cap.ts";
import { withoutLostComments } from "./edit-comments.ts";
import { withoutLostNotes } from "./edit-notes.ts";
import { withHiddenSpelling } from "./hidden-spelling.ts";
import type { OfficePackage } from "./package.ts";
import { shownZoom } from "./shown-zoom.ts";
import { withStyleOptions } from "./style-options.ts";
import { withTracking } from "./tracking.ts";
import { withWorkingView } from "./view.ts";
import { withZoom } from "./zoom.ts";

/** The open document as it is kept outside Press: without the notes and comments whose text is gone, with its drop caps in paragraphs of their own, and telling its view, its zoom, how its styles are listed, whether its changes are tracked and whether its spelling errors are hidden. */
export function settledPackage(): OfficePackage {
	const document = currentDocument();
	const { main } = document;
	const commented = { ...document, pack: withoutLostComments(document) };
	const tracked = withTracking(withDropCapsSplit(document, withoutLostNotes(commented)), main);
	const listed = withStyleOptions(withChangeIds(tracked), main);
	const checked = withHiddenSpelling(listed, main);
	const viewed = withWorkingView(checked, main);
	return withZoom(viewed, main, shownZoom("print-layout").percent);
}

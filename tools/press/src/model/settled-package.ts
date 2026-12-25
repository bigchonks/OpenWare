import { withChangeIds } from "./change-ids.ts";
import { currentDocument } from "./document.ts";
import { withoutLostComments } from "./edit-comments.ts";
import { withoutLostNotes } from "./edit-notes.ts";
import type { OfficePackage } from "./package.ts";
import { shownZoom } from "./shown-zoom.ts";
import { withTracking } from "./tracking.ts";
import { withWorkingView } from "./view.ts";
import { withZoom } from "./zoom.ts";

/** The open document as it is kept outside Press: without the notes and comments whose text is gone, and telling its view, its zoom and whether its changes are tracked. */
export function settledPackage(): OfficePackage {
	const document = currentDocument();
	const { main } = document;
	const commented = { ...document, pack: withoutLostComments(document) };
	const tracked = withTracking(withoutLostNotes(commented), main);
	const viewed = withWorkingView(withChangeIds(tracked), main);
	return withZoom(viewed, main, shownZoom("print-layout").percent);
}

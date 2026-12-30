import { withChangeIds } from "./change-ids.ts";
import { withCommonParts } from "./common-parts.ts";
import { currentDocument } from "./document.ts";
import { withDropCapsSplit } from "./drop-cap.ts";
import { withoutLostComments } from "./edit-comments.ts";
import { withoutLostNotes } from "./edit-notes.ts";
import { withHiddenSpelling } from "./hidden-spelling.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { savedPercent } from "./shown-zoom.ts";
import { withStyleOptions } from "./style-options.ts";
import { withTracking } from "./tracking.ts";
import { view, withWorkingView } from "./view.ts";
import { withZoom, zoomChoice } from "./zoom.ts";

/** The view and the zoom that the user had as the document was last taken in from other people, whose own its file tells. */
let heldView: readonly unknown[] = [];

/** What a file tells of the way the document is looked at. */
function viewNow(): readonly unknown[] {
	return [view(), zoomChoice("print-layout")];
}

/** Notes that the document tells the view and the zoom of other people, which it does until the user changes their own. */
export function holdView(): void {
	heldView = viewNow();
}

/** The open document without the notes and comments whose text is gone, with its drop caps in paragraphs of their own, and telling how its styles are listed, whether its changes are tracked and whether its spelling errors are hidden. */
function settledText(document: OpenDocument): OfficePackage {
	const { main } = document;
	const commented = { ...document, pack: withoutLostComments(document) };
	const tracked = withTracking(withDropCapsSplit(document, withoutLostNotes(commented)), main);
	const listed = withStyleOptions(withChangeIds(tracked), main);
	return withHiddenSpelling(listed, main);
}

function withView(pack: OfficePackage, main: string): OfficePackage {
	return withZoom(withWorkingView(pack, main), main, savedPercent());
}

/** The open document as it is kept outside Press: with nothing left over in it, and telling the view and the zoom too. */
export function settledPackage(): OfficePackage {
	const document = currentDocument();
	return withView(settledText(document), document.main);
}

/** The open document as people who work on it together share it. Each has a view and a zoom of their own, so it tells those that were changed last. */
export function sharedPackage(): OfficePackage {
	const document = currentDocument();
	const { main } = document;
	const settled = settledText(document);
	const isHeld = viewNow().every((each, index) => each === heldView[index]);
	return withCommonParts(isHeld ? settled : withView(settled, main), main);
}

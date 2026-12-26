import { t } from "../text.ts";
import { isPictureSelection } from "./object-selection.ts";
import { type PanePage, PICTURE_PAGE, panePage, tabOfPage, taskPane } from "./task-pane.ts";

/** The page of the Format Shape pane that shows now. Pictures have no text, and so none of its pages, and alone have one for themselves. */
export function shownPage(): PanePage {
	const page = panePage();
	const isMissing = isPictureSelection()
		? tabOfPage(page) === "text-options"
		: page === PICTURE_PAGE;
	return isMissing ? "fill-line" : page;
}

/** The name of the open task pane, or null while none is. The Format Shape pane is named after what is selected. */
export function taskPaneName(): string | null {
	const pane = taskPane();
	if (pane === null) return null;
	const isForPictures = pane === "format-shape" && isPictureSelection();
	return isForPictures ? t("picture.format") : t(`${pane}.title`);
}

/** The name of the tab that is chosen in the open task pane, or null for a pane without tabs. For pictures the pages are its only tabs. */
export function taskPaneTab(): string | null {
	if (taskPane() !== "format-shape") return null;
	const page = shownPage();
	return t(`format-shape.${isPictureSelection() ? page : tabOfPage(page)}`);
}

import { changeParagraphs } from "./change-paragraphs.ts";
import { applyEdit, selection } from "./document.ts";
import { fitGroups } from "./fit-groups.ts";
import type { OfficePackage } from "./package.ts";
import { isInside, type SelectedObject } from "./selected-objects.ts";
import { selectedPictures } from "./selected-pictures.ts";
import { currentLayout } from "./state.ts";
import type { XmlElement } from "./xml.ts";

/** How a command changes the element that draws a selected picture. */
export type PictureChange = (own: XmlElement, picture: SelectedObject) => XmlElement;

/** Changes the selected pictures in `pack`, the document's package with what they show next, as one step of Undo. */
export function changePictures(
	name: string,
	{ pack, change }: { readonly pack: OfficePackage; readonly change: PictureChange },
	repeat: () => void,
): void {
	const layout = currentLayout();
	const pictures = selectedPictures(layout);
	const changes = pictures.map((picture) => {
		const { element } = picture.drawing;
		const { story } = picture.placed.anchored.paragraph;
		return [{ element, story }, (own: XmlElement) => change(own, picture)] as const;
	});
	if (changes.length === 0) return;
	const changed = fitGroups(
		layout,
		changeParagraphs({ pack }, new Map(changes)),
		pictures.filter(isInside).map(({ placed }) => placed),
	);
	applyEdit({ name, pack: changed, selection: selection(), repeat });
}

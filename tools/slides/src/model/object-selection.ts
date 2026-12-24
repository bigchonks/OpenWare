import { currentSlide, objectSelection, selectOnSlide, type TextSelection } from "./document.ts";
import type { DrawnObject } from "./objects.ts";

/** The objects and those of the groups among them, back to front, each group before what it holds. */
export function everyObject(objects: readonly DrawnObject[]): DrawnObject[] {
	return objects.flatMap((object) => [object, ...everyObject(object.children)]);
}

/** The object of the current slide named `name`, in a group or not. */
export function findObject(name: string): DrawnObject | undefined {
	return everyObject(currentSlide()?.objects ?? []).find((object) => object.name === name);
}

/** The groups that hold the object of the current slide named `name`, from the innermost out. */
export function groupsAround(name: string): DrawnObject[] {
	const holds = (group: DrawnObject) =>
		everyObject(group.children).some((object) => object.name === name);
	return everyObject(currentSlide()?.objects ?? [])
		.filter(holds)
		.toReversed();
}

/** The selected objects of the current slide, back to front. */
export function selectedObjects(): DrawnObject[] {
	const { names } = objectSelection();
	if (names.size === 0) return [];
	return everyObject(currentSlide()?.objects ?? []).filter((object) => names.has(object.name));
}

/** The selected objects that are not inside another selected one, back to front. */
export function outermostSelected(): DrawnObject[] {
	const selected = selectedObjects();
	const names = new Set(selected.map(({ name }) => name));
	return selected.filter(({ name }) => !groupsAround(name).some((group) => names.has(group.name)));
}

/** The object whose text is being edited, or undefined while none is. */
export function editedObject(): DrawnObject | undefined {
	return objectSelection().text === null ? undefined : selectedObjects()[0];
}

/** The selected text of the object being edited, or null while none is. */
export function editedText(): TextSelection | null {
	return editedObject() === undefined ? null : objectSelection().text;
}

/** The objects that text commands act on: the one being edited, else those that hold text among the selected ones and in the selected groups. */
export function textObjects(): DrawnObject[] {
	const edited = editedObject();
	if (edited !== undefined) return [edited];
	const objects = new Set(everyObject(selectedObjects()));
	return [...objects].filter((object) => object.text !== null);
}

/** The selected objects of some kinds, and those in the selected groups. */
function selectedOfKinds(...kinds: readonly DrawnObject["kind"][]): DrawnObject[] {
	const objects = new Set(everyObject(selectedObjects()));
	return [...objects].filter(({ kind }) => kinds.includes(kind));
}

/** The shapes that shape commands act on, text boxes and placeholders among them: those selected and those in the selected groups. */
export function selectedShapes(): DrawnObject[] {
	return selectedOfKinds("shape", "text-box");
}

/** The selected pictures, without those inside a selected group. */
export function selectedPictures(): DrawnObject[] {
	return selectedObjects().filter(({ kind }) => kind === "picture");
}

/** The objects that outline commands act on: the shapes that shape commands do, and lines and connectors. */
export function outlinedObjects(): DrawnObject[] {
	return selectedOfKinds("shape", "text-box", "connector");
}

/** Selects the objects named, and no other. Text is no longer edited. */
export function selectObjects(names: Iterable<string>): void {
	selectOnSlide({ names: new Set(names), text: null });
}

/** Edits the text of the object named, with `text` selected. */
export function selectText(name: string, text: TextSelection): void {
	selectOnSlide({ names: new Set([name]), text });
}

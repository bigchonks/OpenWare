import { findObject, selectedObjects } from "../../../model/object-selection.ts";
import { plainText } from "../../../model/text.ts";
import { clickMode } from "../logic/click-mode.ts";
import { clickedName } from "../logic/clicked-name.ts";
import { listen, runCommand, type Session } from "../state.ts";

/** The names of the objects at an element of the slide, from the innermost to the group around them all. */
function objectsAt(target: Element | null): string[] {
	const object = target?.closest<HTMLElement>("[data-object]");
	if (!object) return [];
	return [object.dataset.object ?? "", ...objectsAt(object.parentElement)];
}

/** Whether a click on `target` puts the text cursor in the object: on one of its lines, or anywhere in an empty placeholder. */
function startsEditing(name: string, target: Element): boolean {
	const object = findObject(name);
	if (object === undefined || object.text === null) return false;
	const isEmptyPlaceholder = object.placeholder !== null && plainText(object.text) === "";
	return isEmptyPlaceholder || target.closest("p") !== null;
}

/** Whether the browser handles a press itself: with another button, or inside the text being edited, where it moves the cursor and selects text. */
function isBrowsers(button: number, target: Element): boolean {
	return button !== 0 || target.closest("[contenteditable]") !== null;
}

/** Makes a click on an object of the slide editor select it, or put the text cursor in its text. */
export function ObjectClicks(props: { session: Session; region: HTMLElement | undefined }) {
	const select = (event: MouseEvent, under: readonly string[]) => {
		// The browser would select text of the page and move the focus.
		event.preventDefault();
		props.region?.focus({ preventScroll: true });
		const selected = new Set(selectedObjects().map((object) => object.name));
		const objects = [clickedName(under, selected)];
		runCommand(props.session, "object.select", { objects, mode: clickMode(event) });
	};
	const press = (event: MouseEvent) => {
		const target = event.target as Element;
		const under = objectsAt(target);
		const [object] = under;
		if (object === undefined || isBrowsers(event.button, target)) return;
		if (clickMode(event) === "toggle" || !startsEditing(object, target)) select(event, under);
		// The text can be edited from here on, so the browser puts the cursor where the pointer is.
		else runCommand(props.session, "text.edit", { object });
	};
	listen(() => props.region, "mousedown", press);
	return null;
}

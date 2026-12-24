import { listen } from "../../../model/listen.ts";
import { findObject, groupsAround, selectedObjects } from "../../../model/object-selection.ts";
import { promptOf } from "../../../model/prompt.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import type { Point } from "../../../model/turn-point.ts";
import { isDrag } from "../../../shared/is-drag.ts";
import { objectNamesAt } from "../../../shared/object-names-at.ts";
import { clickMode } from "../logic/click-mode.ts";
import { clickedName } from "../logic/clicked-name.ts";

/** A press on an object, which is a click once it is let go of in place. */
interface Press {
	readonly at: Point;
	/** The names of the objects pressed, from the innermost to the group around them all. */
	readonly under: readonly string[];
	/** The object whose text a click puts the text cursor in, or undefined where it selects. */
	readonly edits: string | undefined;
	/** Whether the press itself selected the object. */
	readonly hasSelected: boolean;
}

/** Whether a click on `target` puts the text cursor in the object: on one of its lines, or anywhere in an empty placeholder. In a group, clicks first select the group and then the object. */
function startsEditing(name: string, target: Element, selected: ReadonlySet<string>): boolean {
	const object = findObject(name);
	if (object === undefined || object.text === null) return false;
	if (groupsAround(name).length > 0 && !selected.has(name)) return false;
	return promptOf(object) !== null || target.closest("p") !== null;
}

/** Whether the browser handles a press itself: with another button, or inside the text being edited, where it moves the cursor and selects text. */
function isBrowsers(button: number, target: Element): boolean {
	return button !== 0 || target.closest("[contenteditable]") !== null;
}

function selectedNames(): Set<string> {
	return new Set(selectedObjects().map((object) => object.name));
}

/** The place in the page's text nearest a point of the window. WebKit knows only the older way to ask. */
function textPlaceAt({ x, y }: Point): readonly [node: Node, offset: number] | undefined {
	const position = document.caretPositionFromPoint?.(x, y);
	if (position) return [position.offsetNode, position.offset];
	const range = document.caretRangeFromPoint?.(x, y);
	return range ? [range.startContainer, range.startOffset] : undefined;
}

/** Edits the text of the object named, with the text cursor where it was clicked, or at the end of text that was clicked beside. */
function editAt(session: Session, name: string, point: Point): void {
	runCommand(session, "text.edit", { object: name });
	const [node, offset] = textPlaceAt(point) ?? [];
	const isInText = node?.parentElement?.closest("[contenteditable='true']");
	if (node !== undefined && isInText) document.getSelection()?.collapse(node, offset);
}

/**
 * Makes a click on an object of the slide editor select it, or put the text cursor in its text. An
 * object not selected is selected as soon as it is pressed, so that a drag can move it; the rest
 * waits for the pointer to be let go of, as a drag of selected objects or with Ctrl keeps them selected.
 */
export function ObjectClicks(props: { session: Session; region: HTMLElement | undefined }) {
	let pressed: Press | null = null;
	const select = (event: MouseEvent, under: readonly string[]) => {
		const objects = [clickedName(under, selectedNames())];
		runCommand(props.session, "object.select", { objects, mode: clickMode(event) });
	};
	const press = (event: MouseEvent) => {
		const target = event.target as Element;
		const under = objectNamesAt(target);
		const [object] = under;
		if (object === undefined || isBrowsers(event.button, target)) return;
		// The browser would select text of the page and move the focus.
		event.preventDefault();
		props.region?.focus({ preventScroll: true });
		const isSingle = clickMode(event) === "single";
		const selected = selectedNames();
		const hasSelected = isSingle && !under.some((name) => selected.has(name));
		const edits = isSingle && startsEditing(object, target, selected) ? object : undefined;
		pressed = { at: { x: event.clientX, y: event.clientY }, under, edits, hasSelected };
		if (hasSelected) select(event, under);
	};
	const release = (event: MouseEvent) => {
		const click = pressed;
		pressed = null;
		const at = { x: event.clientX, y: event.clientY };
		if (click === null || isDrag(click.at, at)) return;
		if (click.edits !== undefined) editAt(props.session, click.edits, at);
		else if (!click.hasSelected) select(event, click.under);
	};
	listen(() => props.region, "mousedown", press);
	listen(() => document, "mouseup", release);
	return null;
}

import { createEffect, on } from "solid-js";
import { isDraggingCells } from "../../../model/cell-drag.ts";
import { currentSlide, type TextSelection } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import { editedText } from "../../../model/object-selection.ts";
import { isPainting } from "../../../model/painter.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { markBeside } from "../../../shared/mark-beside.ts";
import { showRange } from "../../../shared/show-range.ts";
import { type EditedText, TextInput } from "../../../shared/ui/text-input.tsx";
import { keyMove } from "../logic/key-move.ts";

/** Whether a control outside the slide has the focus, or the notes do, which then keep it. A table's cell, a text box even while it is not edited, does not. */
function isFocusElsewhere(): boolean {
	const others = "button, input, textarea, [role='option'], [role='textbox']:not([data-cell] *)";
	return document.activeElement?.matches(others) ?? false;
}

/** Selects the text that a person selects in the page, but for what the browser selects along the way of a drag across cells. */
function select(session: Session, { start, end, isBackward = false }: TextSelection): void {
	if (isDraggingCells()) return;
	runCommand(session, "text.select", { start, end, backward: isBackward });
}

/** Selects text as `select` does, but while the Format Painter is on only once the pointer is let go of, as the first characters of a drag would take the formatting alone. */
function createDragSelect(session: Session, region: () => HTMLElement | undefined) {
	let isPressed = false;
	let held: TextSelection | null = null;
	listen(region, "mousedown", () => {
		isPressed = true;
	});
	listen(
		() => document,
		"mouseup",
		() => {
			const range = held;
			isPressed = false;
			held = null;
			if (range !== null) select(session, range);
		},
	);
	return (range: TextSelection): void => {
		if (isPressed && isPainting()) held = range;
		else select(session, range);
	};
}

/** Puts the focus in the text being edited and shows what is selected of it, or marks that while a dialog beside the slide has the focus. */
function showCursor(text: HTMLElement | undefined, range: TextSelection): void {
	if (markBeside("slide-text", text, range) || text === undefined) return;
	text.focus({ preventScroll: true });
	// Behind an open dialog the text takes no focus, and WebKit would forget a selection made then.
	if (document.activeElement === text) showRange(text, range);
}

/** Moves the text cursor on a key that moves it otherwise than the browser would. */
function moveByKey(session: Session, event: KeyboardEvent): void {
	const move = keyMove(event);
	if (move === undefined || event.isComposing) return;
	event.preventDefault();
	runCommand(session, "text.move", { ...move });
}

/**
 * Lets a person type in the object whose text is edited. The browser draws the text cursor and
 * moves it by characters and lines; each change to the text runs as a command, which draws the text again.
 */
export function TextEditing(props: { session: Session; region: HTMLElement | undefined }) {
	const editedElement = () =>
		props.region?.querySelector<HTMLElement>("[contenteditable]") ?? undefined;
	// Follows the slide too, as each change draws its text again, which loses the browser's selection.
	createEffect(
		on([editedText, currentSlide], ([range], before) => {
			if (range !== null) {
				showCursor(editedElement(), range);
				return;
			}
			markBeside("slide-text", undefined, null);
			if (before?.[0] && !isFocusElsewhere()) props.region?.focus({ preventScroll: true });
		}),
	);
	/** Shows the selection again where the focus comes back from a menu or a dialog, as the browser may have lost it. */
	const showAgain = () => {
		const range = editedText();
		if (range !== null) showCursor(editedElement(), range);
	};
	const selectDragged = createDragSelect(props.session, () => props.region);
	const edited: EditedText = {
		element: editedElement,
		selection: editedText,
		select: selectDragged,
		type: (text) => runCommand(props.session, "text.type", { text }),
		remove: (deletion) => runCommand(props.session, "text.delete", { ...deletion }),
		press: (event) => {
			if (editedElement() !== undefined) moveByKey(props.session, event);
		},
	};
	listen(() => props.region, "focusin", showAgain);
	return <TextInput region={props.region} edited={edited} />;
}

import { createEffect, on } from "solid-js";
import { currentSlide, type TextSelection } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import { editedText } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { showRange } from "../../../shared/show-range.ts";
import { type EditedText, TextInput } from "../../../shared/ui/text-input.tsx";
import { keyMove } from "../logic/key-move.ts";

/** Whether a control outside the slide has the focus, or the notes do, which then keep it. */
function isFocusElsewhere(): boolean {
	const others = "button, input, [role='option'], [role='textbox']";
	return document.activeElement?.matches(others) ?? false;
}

/**
 * Lets a person type in the object whose text is edited. The browser draws the text cursor and
 * moves it by characters and lines; each change to the text runs as a command, which draws the text again.
 */
export function TextEditing(props: { session: Session; region: HTMLElement | undefined }) {
	const editedElement = () =>
		props.region?.querySelector<HTMLElement>("[contenteditable]") ?? undefined;
	const showCursor = (range: TextSelection) => {
		const text = editedElement();
		if (text === undefined) return;
		text.focus({ preventScroll: true });
		// Behind an open dialog the text takes no focus, and WebKit would forget a selection made then.
		if (document.activeElement === text) showRange(text, range);
	};
	// Follows the slide too, as each change draws its text again, which loses the browser's selection.
	createEffect(
		on([editedText, currentSlide], ([range], before) => {
			if (range !== null) showCursor(range);
			else if (before?.[0] && !isFocusElsewhere()) props.region?.focus({ preventScroll: true });
		}),
	);
	/** Shows the selection again where the focus comes back from a menu, as the browser may have lost it. */
	const showAgain = () => {
		const range = editedText();
		if (range !== null) showCursor(range);
	};
	const edited: EditedText = {
		element: editedElement,
		selection: editedText,
		select: ({ start, end, isBackward: backward = false }) =>
			runCommand(props.session, "text.select", { start, end, backward }),
		type: (text) => runCommand(props.session, "text.type", { text }),
		remove: (deletion) => runCommand(props.session, "text.delete", { ...deletion }),
		press: (event) => {
			const move = keyMove(event);
			if (editedElement() === undefined || move === undefined || event.isComposing) return;
			event.preventDefault();
			runCommand(props.session, "text.move", { ...move });
		},
	};
	listen(() => props.region, "focusin", showAgain);
	return <TextInput region={props.region} edited={edited} />;
}

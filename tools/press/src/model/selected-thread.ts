import { batch, createSignal } from "solid-js";
import type { CommentThread } from "./comments.ts";
import { select, selection } from "./document.ts";
import type { OpenDocument } from "./open-document.ts";
import { cursorAt, type Selection } from "./selection.ts";

/** The thread chosen last, by the w:id of its first comment, and what was selected with it. */
const [chosen, setChosen] = createSignal<{ id: string; selection: Selection } | null>(null);

/** The thread that is selected, until something else is, or undefined for none. */
export function selectedThread({ comments }: OpenDocument): CommentThread | undefined {
	const last = chosen();
	if (last === null || last.selection !== selection()) return undefined;
	return comments.find(({ first }) => first.id === last.id);
}

/** Has the thread whose first comment has the w:id `id` selected with what is selected now. */
export function chooseThread(id: string): void {
	setChosen({ id, selection: selection() });
}

/** Selects a thread with the cursor at the start of the text it is on. */
export function selectThread({ first, start }: CommentThread): void {
	batch(() => {
		select(cursorAt(start));
		chooseThread(first.id);
	});
}

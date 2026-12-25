import { createSignal } from "solid-js";
import { t } from "../text.ts";
import { choice } from "./arguments.ts";
import { type Arguments, Question } from "./command.ts";
import { documentName, hasUnsavedChanges } from "./document.ts";
import type { Session } from "./session.ts";

/** What goes on once the Save changes? dialog is answered, or null while it is closed. */
const [asked, setAsked] = createSignal<(() => Promise<unknown>) | null>(null);

export { asked };

/** Opens the Save changes? dialog. `proceed` runs once it is answered, unless the answer is Cancel. */
export function askUnsaved(proceed: () => Promise<unknown>): void {
	setAsked(() => proceed);
}

/** Closes the Save changes? dialog. */
export function closeUnsaved(): void {
	setAsked(null);
}

/** What the Save changes? dialog asks. */
export function unsavedQuestion(): string {
	return t("unsaved.question", { file: documentName() });
}

/** Whether a command may replace the open presentation, as its argument unsaved answers. Throws the question when there are unsaved changes and no answer. */
export function mayReplace(args: Arguments): boolean {
	const unsaved = choice(args, "unsaved", { choices: ["discard", "cancel"], usual: undefined });
	if (!hasUnsavedChanges()) return true;
	if (unsaved === undefined) throw new Question(unsavedQuestion());
	return unsaved === "discard";
}

/** The session for commands that replace the presentation: one that meets unsaved changes asks about them in the Save changes? dialog, and runs once that is answered. */
export function askingSession(session: Session): Session {
	return {
		async run(command, args = {}) {
			try {
				return await session.run(command, args);
			} catch (error) {
				if (!(error instanceof Question)) throw error;
				askUnsaved(() => session.run(command, { ...args, unsaved: "discard" }));
				return undefined;
			}
		},
	};
}

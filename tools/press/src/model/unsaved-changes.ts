import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { t } from "../text.ts";
import { choice } from "./arguments.ts";
import { type Arguments, Question } from "./command.ts";
import { documentName, hasUnsavedChanges } from "./document.ts";

/** What the Save changes? dialog asks. */
export function unsavedQuestion(): string {
	return t("unsaved.question", { file: documentName() });
}

/** Whether another document may take the open one's place, as the argument `unsaved` says. Throws the question where there are changes to save and it says nothing. */
export function mayReplaceDocument(args: Arguments): boolean {
	const unsaved = choice(args, "unsaved", { choices: ["discard", "cancel"], usual: undefined });
	if (!hasUnsavedChanges()) return true;
	if (unsaved === undefined) throw new Question(unsavedQuestion());
	return unsaved === "discard";
}

/** What goes on once the Save changes? dialog is answered, or null while it is closed. */
const [asked, setAsked] = createSignal<(() => Promise<unknown>) | null>(null);

export { asked };

/** Has the Save changes? dialog ask before something goes on. */
export function askUnsaved(next: () => Promise<unknown>): void {
	setAsked(() => next);
}

/** Runs one of the interface's actions; the alert already shows any problem it met. */
export async function attempt(action: () => Promise<unknown>): Promise<void> {
	await action().catch(() => undefined);
}

/**
 * Answers the Save changes? dialog: `save` saves first and goes on with what it is given, discard
 * goes on at once, and cancel leaves everything as it is.
 */
export async function answerUnsaved(
	reply: "discard" | "cancel" | ((next: () => void) => Promise<void>),
): Promise<void> {
	const proceed = asked();
	setAsked(null);
	if (proceed === null || reply === "cancel") return;
	if (reply === "discard") await attempt(proceed);
	else await reply(() => void attempt(proceed));
}

/** Runs a command that puts another document in place of the open one, asking first whether to save unsaved changes, and `onStarted` once it has. */
export async function requestReplacing(
	session: HeadlessSession,
	command: string,
	args: Arguments = {},
	onStarted: () => void = () => undefined,
): Promise<void> {
	try {
		await session.run(command, args);
		onStarted();
	} catch (error) {
		if (!(error instanceof Question)) return;
		askUnsaved(async () => {
			await session.run(command, { ...args, unsaved: "discard" });
			onStarted();
		});
	}
}

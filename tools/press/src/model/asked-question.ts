import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Arguments, Question } from "./command.ts";
import { acceptDialog } from "./command-actions.ts";

/** What a command asks before it goes on, as a dialog shows it. */
interface AskedQuestion {
	readonly title: string;
	readonly text: string;
	/** Runs the command with the answer Yes, and closes the dialog. */
	accept(): void;
}

/** The question that is asked now, or null while none is. */
const [askedQuestion, setAskedQuestion] = createSignal<AskedQuestion | null>(null);

export { askedQuestion };

export function closeQuestion(): void {
	setAskedQuestion(null);
}

/** Runs a command that may ask something first. The dialog then asks it under `title`, and Yes runs the command with `confirmed`. */
export async function runAsking(
	session: HeadlessSession,
	command: string,
	{ title, confirmed }: { readonly title: string; readonly confirmed: Arguments },
): Promise<void> {
	try {
		await session.run(command);
	} catch (error) {
		if (!(error instanceof Question)) return;
		const accept = () => void acceptDialog(session, command, confirmed, closeQuestion);
		setAskedQuestion({ title, text: error.message, accept });
	}
}

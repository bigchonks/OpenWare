import { createSignal } from "solid-js";
import type { Arguments } from "./command.ts";
import { problem as commandProblem, setProblem } from "./document.ts";
import type { Session } from "./session.ts";

/** What a dialog runs a command with, and what it does with the result. */
interface Attempt {
	readonly args: Arguments;
	readonly onDone: (result: unknown) => void;
}

/** A dialog that runs a command with its settings: whether it is open, and the problem it shows. */
export function commandDialog() {
	const [isOpen, setOpen] = createSignal(false);
	const [problem, setShown] = createSignal<string | null>(null);
	const close = (): void => {
		setOpen(false);
	};
	/** Runs a command and gives its result to `onDone`, or shows the problem that it meets. */
	const attempt = async (
		session: Session,
		command: string,
		{ args, onDone }: Attempt,
	): Promise<void> => {
		try {
			onDone(await session.run(command, args));
		} catch {
			setShown(commandProblem());
			setProblem(null);
		}
	};
	return {
		isOpen,
		problem,
		open(): void {
			setShown(null);
			setOpen(true);
		},
		close,
		/** Runs a command and closes the dialog. It shows a problem itself, and stays open while there is one. */
		run: (session: Session, command: string, args: Arguments): Promise<void> =>
			attempt(session, command, { args, onDone: close }),
		/** Runs a command and leaves the dialog open. */
		runInPlace(session: Session, command: string, given: Attempt): Promise<void> {
			setShown(null);
			return attempt(session, command, given);
		},
	};
}

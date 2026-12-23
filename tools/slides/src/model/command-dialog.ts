import { createSignal } from "solid-js";
import type { Arguments } from "./command.ts";
import { problem as commandProblem, setProblem } from "./document.ts";
import type { Session } from "./session.ts";

/** A dialog that runs a command with its settings: whether it is open, and the problem it shows. */
export function commandDialog() {
	const [isOpen, setOpen] = createSignal(false);
	const [problem, setShown] = createSignal<string | null>(null);
	const close = (): void => {
		setOpen(false);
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
		async run(session: Session, command: string, args: Arguments): Promise<void> {
			try {
				await session.run(command, args);
				close();
			} catch {
				setShown(commandProblem());
				setProblem(null);
			}
		},
	};
}

import { type Arguments, Question } from "./command.ts";
import type { Session } from "./session.ts";

/** The session for commands that may ask something before they go on: `ask` opens the dialog that asks it, given the command that waits for the answer. */
export function sessionAsking(
	session: Session,
	ask: (command: string, args: Arguments) => void,
): Session {
	return {
		async run(command, args = {}) {
			try {
				return await session.run(command, args);
			} catch (error) {
				if (!(error instanceof Question)) throw error;
				ask(command, args);
				return undefined;
			}
		},
	};
}

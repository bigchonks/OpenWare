import type { HeadlessSession } from "@openware/tool-sdk/headless";
import type { Arguments } from "./command.ts";

/** The session that the interface runs its commands through. */
export type Session = Pick<HeadlessSession, "run">;

/** Runs a command for the interface; the alert already shows any problem it met. */
export function runCommand(session: Session, command: string, args: Arguments = {}): void {
	session.run(command, args).catch(() => undefined);
}

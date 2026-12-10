import { type Command, command } from "../../model/command.ts";
import { setSyncLock, syncLock } from "../../model/sync-lock.ts";

/** Sync-Lock; `on` sets it, omitted flips it. */
export const syncLockCommand: Command = {
	...command("tracks.sync-lock", "Keep tracks synchronized (Sync-Lock)", undefined, ({ on }) =>
		setSyncLock(typeof on === "boolean" ? on : !syncLock()),
	),
	checked: syncLock,
};

export const commands: Command[] = [syncLockCommand];

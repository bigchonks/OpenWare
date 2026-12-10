import { createSignal } from "solid-js";
import { type Command, command } from "../../model/command.ts";
import { isModified, onHistoryChange, pushState } from "../../model/history.ts";
import {
	addStatePart,
	isStarting,
	keepFile,
	keptFile,
	onSessionEnd,
	onSessionStart,
	openInSession,
	saveFormat,
} from "../../model/session-parts.ts";

const WORK = "recovery";

const [offered, setOffered] = createSignal(false);

function keepUnsavedWork(): void {
	if (isStarting()) return;
	keepFile(WORK, isModified() ? saveFormat("project")?.({ backup: true }) : undefined);
}
onHistoryChange(keepUnsavedWork);
// Closing closes the project without saving, leaving nothing to recover; a crash leaves it.
onSessionEnd((crash) => {
	if (!crash) keepFile(WORK, undefined);
});
// Starting with kept work opens the dialog; a new session has none.
onSessionStart((fresh) => setOffered(!fresh && keptFile(WORK) !== undefined));
addStatePart(() => ({ recoverProjects: offered() }));

async function recover(): Promise<void> {
	const work = keptFile(WORK);
	setOffered(false);
	if (work === undefined) return;
	await openInSession([work]);
	pushState("Recovered unsaved work", "Recover");
}
const offering = (each: Command): Command => ({ ...each, enabled: offered });

/** Discard drops the work for good; Skip keeps it for the next start. */
export const [recoverCommand, discardCommand, skipCommand] = [
	command("recovery.recover", "Recover", undefined, recover),
	command("recovery.discard", "Discard", undefined, () => {
		setOffered(false);
		keepFile(WORK, undefined);
	}),
	command("recovery.skip", "Skip", undefined, () => setOffered(false)),
].map(offering) as [Command, Command, Command];
export const commands = [recoverCommand, discardCommand, skipCommand];
export const offeredName = () => keptFile(WORK)?.name.replace(/\.audioproj$/, "") ?? "";
export { offered };

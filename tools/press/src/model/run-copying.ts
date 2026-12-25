import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { focusDocument } from "../shared/focus-document.ts";

/** Runs a command that copies a text of its own, and puts that text on the clipboard in place of the selection. */
export async function runCopying(session: HeadlessSession, command: string): Promise<void> {
	const text = await session.run(command);
	if (typeof text !== "string") return;
	const onCopy = (event: ClipboardEvent) => {
		event.preventDefault();
		event.stopPropagation();
		event.clipboardData?.setData("text/plain", text);
	};
	focusDocument();
	document.addEventListener("copy", onCopy, { capture: true });
	document.execCommand("copy");
	document.removeEventListener("copy", onCopy, { capture: true });
}

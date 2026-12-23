import { onCleanup, onMount } from "solid-js";
import { listen } from "../../../model/listen.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { forgetCopied, keepCopied, selectedText } from "../state.ts";

/** Copies and cuts the selected text of the object being edited, and keeps it for the text menu's Paste. */
export function TextCopying(props: { session: Session; region: HTMLElement | undefined }) {
	const copy = (event: ClipboardEvent) => {
		const text = selectedText();
		if (text === "") return;
		event.preventDefault();
		event.clipboardData?.setData("text/plain", text.replaceAll("\v", "\n"));
		keepCopied(text);
		if (event.type === "cut") runCommand(props.session, "text.delete");
	};
	listen(() => props.region, "copy", copy);
	listen(() => props.region, "cut", copy);
	// Another app may copy something else while the person is away from this one.
	onMount(() => addEventListener("blur", forgetCopied));
	onCleanup(() => removeEventListener("blur", forgetCopied));
	return null;
}

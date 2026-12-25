import { onCleanup, onMount } from "solid-js";
import { type Clipboard, clipboard } from "../../../model/clipboard.ts";
import { notesSelection } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { noteLeaving } from "../state.ts";

/** The attribute that marks what this tool copied in the HTML that the browser's clipboard holds, as not every browser keeps a type of the tool's own there. */
const MARK = "data-openware-slides";

/** What this tool gave the browser's clipboard last, with the mark that tells it there from anything copied since. */
let given: { readonly mark: string; readonly copied: Clipboard } | undefined;

/** Whether a cut, copy or paste is another part's: of a box being typed in, of a dialog, or of the notes. */
function isOthers(event: ClipboardEvent): boolean {
	if (event.defaultPrevented || notesSelection() !== null) return true;
	// The event itself may name the whole page, in a browser that has nothing selected.
	const isInBox = document.activeElement?.matches("input, textarea") ?? false;
	const asking = document.querySelector("dialog[open]:not([aria-modal='false'])");
	return isInBox || asking !== null;
}

/** Text as HTML that holds a mark, a paragraph for each line. */
function markedHtml(text: string, mark: string): string {
	const marked = document.createElement("div");
	marked.setAttribute("data-openware-slides", mark);
	for (const line of text === "" ? [] : text.split("\n")) {
		const paragraph = document.createElement("p");
		paragraph.textContent = line;
		marked.append(paragraph);
	}
	return new XMLSerializer().serializeToString(marked);
}

/** Runs Cut or Copy, and gives the browser's clipboard the text of what was copied. */
function copy(session: Session, event: ClipboardEvent): void {
	const before = clipboard();
	runCommand(session, event.type === "cut" ? "edit.cut" : "edit.copy");
	const copied = clipboard();
	if (copied === null || copied === before) return;
	event.preventDefault();
	given = { mark: crypto.randomUUID(), copied };
	const text = copied.text.replaceAll("\v", "\n");
	event.clipboardData?.setData("text/plain", text);
	event.clipboardData?.setData("text/html", markedHtml(text, given.mark));
}

/** Whether the browser's clipboard holds what this tool copied last. */
function isOwn(data: DataTransfer): boolean {
	if (given === undefined || given.copied !== clipboard()) return false;
	return data.getData("text/html").includes(`${MARK}="${given.mark}"`);
}

/** The picture that another app copied, or undefined where it copied text, which may come with a picture of itself. */
function pictureIn(data: DataTransfer): File | undefined {
	const isText = data.types.includes("text/html") && data.getData("text/plain") !== "";
	return isText ? undefined : [...data.files].find(({ type }) => type.startsWith("image/"));
}

async function pastePicture(session: Session, picture: File): Promise<void> {
	const bytes = new Uint8Array(await picture.arrayBuffer());
	runCommand(session, "edit.paste", { files: [{ name: picture.name, bytes }] });
}

/** Pastes what the browser's clipboard holds: what this tool copied, or a picture or text of another app. */
function paste(session: Session, event: ClipboardEvent): void {
	const data = event.clipboardData;
	if (data === null) return;
	event.preventDefault();
	const [picture, text] = [pictureIn(data), data.getData("text/plain")];
	if (isOwn(data)) runCommand(session, "edit.paste");
	else if (picture !== undefined) void pastePicture(session, picture);
	else if (text !== "") runCommand(session, "edit.paste", { text });
}

/** Lets the menus use the browser's clipboard, as far as it does, and notes when another app may have copied something. */
function helpMenus(): void {
	// Some browsers cut and copy from a menu only where text is selected, unless told that they can.
	const allow = (event: Event) => event.preventDefault();
	onMount(() => {
		addEventListener("blur", noteLeaving);
		document.addEventListener("beforecut", allow);
		document.addEventListener("beforecopy", allow);
	});
	onCleanup(() => {
		removeEventListener("blur", noteLeaving);
		document.removeEventListener("beforecut", allow);
		document.removeEventListener("beforecopy", allow);
	});
}

/** Runs `action`, which may draw the thumbnail that has the focus anew, and keeps the focus in its pane. */
function keepFocus(action: () => void): void {
	const list = document.activeElement?.closest<HTMLElement>("[role='listbox']");
	action();
	list?.focus({ preventScroll: true });
}

/** Answers Ctrl+X, Ctrl+C and Ctrl+V, which the browser passes on as events that let a page use its clipboard. */
export function ClipboardKeys(props: { session: Session }) {
	const answer = (run: (session: Session, event: ClipboardEvent) => void) => {
		return (event: ClipboardEvent) => {
			if (!isOthers(event)) keepFocus(() => run(props.session, event));
		};
	};
	listen(() => document, "cut", answer(copy));
	listen(() => document, "copy", answer(copy));
	listen(() => document, "paste", answer(paste));
	helpMenus();
	return null;
}

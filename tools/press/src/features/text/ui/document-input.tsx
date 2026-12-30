import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, type JSX, on, onMount } from "solid-js";
import { croppedPicture } from "../../../model/crop-mode.ts";
import { isReadOnly, openings, selection } from "../../../model/document.ts";
import type { MenuAction } from "../../../model/menu-action.ts";
import { removingBackground } from "../../../model/removing-background.ts";
import { cursorCell } from "../../../model/table-cells.ts";
import { isTakingIn } from "../../../model/taking-in.ts";
import { textMenuCalls } from "../../../model/text-menu.ts";
import { isPhone } from "../../../model/touch.ts";
import { view } from "../../../model/view.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { pressedKeys } from "../../../shared/pressed-keys.ts";
import { t } from "../../../text.ts";
import { inputCommand } from "../logic/input-command.ts";
import { keyCommand } from "../logic/key-command.ts";
import { asksWhatToDelete } from "../state.ts";
import { TextMenu } from "./text-menu.tsx";
import "./document-input.css";

/** What makes the element that holds the pages a text box, as no text field can hold them. */
function textBox() {
	return {
		role: "textbox",
		tabindex: 0,
		contenteditable: true,
		"aria-multiline": true,
		"aria-label": t("document.label"),
		"aria-readonly": isReadOnly(),
	} as const;
}

/** Puts the sink where the document's cursor is drawn, for an input method to open its list beside. */
function placeSink(host: HTMLElement, sink: HTMLElement): void {
	const cursor = host.querySelector("[data-cursor]")?.getBoundingClientRect();
	const corner = host.getBoundingClientRect();
	if (cursor === undefined) return;
	sink.style.left = `${cursor.left - corner.left + host.scrollLeft}px`;
	sink.style.top = `${cursor.top - corner.top + host.scrollTop}px`;
}

/** Takes the sink along with the cursor. A phone's keyboard covers part of the window, which only the browser knows and scrolls the sink clear of, where it may scroll. */
function showSink(host: HTMLElement, sink: HTMLElement, mayScroll: boolean): void {
	placeSink(host, sink);
	if (mayScroll && isPhone() && document.hasFocus()) {
		sink.scrollIntoView({ block: "nearest", inline: "nearest" });
	}
}

/** How many frames a starting Press tries to take the keyboard focus. */
const MOST_FRAMES = 60;

/** Focuses the document as Press starts, which Openware lets it do only some frames after it connects. */
function focusOnceShown(frames: number): void {
	focusDocument();
	if (document.hasFocus() || frames === 0) return;
	requestAnimationFrame(() => focusOnceShown(frames - 1));
}

/** Handles the events in which the browser gives a page its clipboard. */
interface ClipboardHandlers {
	onCopy(event: ClipboardEvent): void;
	onCut(event: ClipboardEvent): void;
	onPaste(event: ClipboardEvent): void;
}

/** The keys of a key press, the 5 of the number pad told apart from the one above the letters. */
function keysOf(event: KeyboardEvent): string {
	return pressedKeys(event, event.code === "Numpad5" ? event.code : event.key);
}

/** What the keys of the document are pressed on. */
function keyTarget() {
	if (croppedPicture() !== null) return "crop";
	if (removingBackground() !== undefined) return "removal";
	if (selection().kind === "objects") return "objects";
	if (cursorCell() !== undefined) return "cell";
	return view() === "outline" ? "outline" : "text";
}

/** The commands that keys and the browser's other inputs run. */
function typingHandlers(session: HeadlessSession, askWhatToDelete: () => void) {
	const runKey = ({ command, args }: NonNullable<ReturnType<typeof keyCommand>>) => {
		if (args?.what === "character-before" && asksWhatToDelete()) askWhatToDelete();
		else void session.run(command, args);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.isComposing) return;
		const command = keyCommand(keysOf(event), keyTarget());
		if (command === undefined) return;
		event.preventDefault();
		runKey(command);
	};
	const onBeforeInput = (event: InputEvent) => {
		if (event.inputType === "insertCompositionText") return;
		event.preventDefault();
		const command = inputCommand(event.inputType, event.data);
		if (command !== undefined) void session.run(command.command, command.args);
	};
	return { onKeyDown, "on:beforeinput": onBeforeInput };
}

/**
 * The document as a text box. The browser changes none of the pages, its children: a key or an
 * input runs a command, and what an input method composes goes through an empty element, the sink.
 */
export function DocumentInput(props: {
	session: HeadlessSession;
	/** What its menu holds alone for the place that was clicked, unless there is nothing. */
	aloneInMenu: readonly MenuAction[];
	/** What its menu holds before Cut for the place that was clicked. */
	firstInMenu: readonly MenuAction[];
	/** What cuts, copies and pastes in its menu. */
	clipboard: readonly MenuAction[];
	/** What the browser's cut, copy and paste do in it. */
	onClipboard: ClipboardHandlers;
	/** What its menu holds after Paste for the place that was clicked. */
	menu: readonly MenuAction[];
	/** Forgets the place that the menu was opened on. */
	onMenuClose: () => void;
	/** Asks what to delete, as Backspace does with some cells of a table selected. */
	onDeleteCells: () => void;
	children: JSX.Element;
}) {
	const [menuAt, setMenuAt] = createSignal<{ x: number; y: number } | null>(null);
	let host: HTMLDivElement | undefined;
	let sink: HTMLSpanElement | undefined;
	const catchInput = () => {
		if (sink !== undefined) document.getSelection()?.collapse(sink, 0);
	};
	const followCursor = (mayScroll: boolean) => {
		if (host !== undefined && sink !== undefined) showSink(host, sink, mayScroll);
	};
	const onCompositionEnd = (event: CompositionEvent) => {
		if (sink !== undefined) sink.textContent = "";
		catchInput();
		if (event.data !== "") void props.session.run("text.type", { text: event.data });
	};
	const onContextMenu = (event: MouseEvent) => {
		event.preventDefault();
		setMenuAt({ x: event.clientX, y: event.clientY });
	};
	const closeMenu = () => {
		if (menuAt() === null) return;
		setMenuAt(null);
		props.onMenuClose();
	};
	const openMenuAtCursor = () => {
		const cursor = host?.querySelector("[data-cursor]")?.getBoundingClientRect();
		if (cursor !== undefined) setMenuAt({ x: cursor.left, y: cursor.bottom });
	};
	createEffect(on(textMenuCalls, openMenuAtCursor, { defer: true }));
	const onDrop = (event: DragEvent) => event.preventDefault();
	const ownHandlers = { onFocus: catchInput, onCompositionEnd, onContextMenu, onDrop };
	// The cursor is drawn by the time a microtask runs, which the effects of its page have not yet done.
	createEffect(
		on(selection, () => {
			const mayScroll = !isTakingIn();
			queueMicrotask(() => followCursor(mayScroll));
		}),
	);
	const showStart = () => {
		host?.scrollTo(0, 0);
		focusDocument();
	};
	createEffect(on(openings, showStart, { defer: true }));
	onMount(() => {
		// A browser asks this before it lets the menu's Cut and Copy run without a selection of its own.
		for (const name of ["beforecopy", "beforecut"]) {
			host?.addEventListener(name, (event) => event.preventDefault());
		}
		focusOnceShown(MOST_FRAMES);
	});
	return (
		<>
			<div
				ref={host}
				class="document-input"
				spellcheck={false}
				{...textBox()}
				{...ownHandlers}
				{...typingHandlers(props.session, () => props.onDeleteCells())}
				{...props.onClipboard}
			>
				<span ref={sink} class="document-input__sink" />
				<div contenteditable={false}>{props.children}</div>
			</div>
			<TextMenu
				at={menuAt()}
				instead={props.aloneInMenu}
				first={props.firstInMenu}
				clipboard={props.clipboard}
				more={props.menu}
				onClose={closeMenu}
			/>
		</>
	);
}

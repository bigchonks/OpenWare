import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { onCleanup, onMount } from "solid-js";
import { copied } from "../../../model/copied.ts";
import { mode } from "../../../model/document.ts";
import type { MenuAction } from "../../../model/menu-action.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { MenuList } from "../../../shared/ui/menu-list.tsx";
import { t } from "../../../text.ts";
import { hasSelectedText, pasteCommand } from "../state.ts";
import "./text-menu.css";

/** A point of the window, in CSS pixels. */
interface Point {
	readonly x: number;
	readonly y: number;
}

/** The menu that right-clicking the text opens at the pointer. */
export function TextMenu(props: {
	session: HeadlessSession;
	at: Point | null;
	/** What it holds alone, unless there is nothing. */
	instead: readonly MenuAction[];
	/** What it holds before Cut for the place that was clicked. */
	first: readonly MenuAction[];
	/** What it holds after Paste for the place that was clicked. */
	more: readonly MenuAction[];
	onClose: () => void;
}) {
	let root: HTMLDivElement | undefined;
	const isViewing = () => mode() === "Viewing";
	const paste = () => {
		const { command, args } = pasteCommand(copied());
		void props.session.run(command, args);
	};
	/** The browser hands the document its cut or copy event, which puts the text on the clipboard. */
	const textActions = (): MenuAction[] => [
		...props.first,
		{
			label: t("edit.cut"),
			shortcuts: ["Ctrl+X"],
			disabled: !hasSelectedText() || isViewing(),
			run: () => document.execCommand("cut"),
		},
		{
			label: t("edit.copy"),
			shortcuts: ["Ctrl+C"],
			disabled: !hasSelectedText(),
			run: () => document.execCommand("copy"),
		},
		{
			label: t("edit.paste"),
			shortcuts: ["Ctrl+V"],
			disabled: copied() === "" || isViewing(),
			run: paste,
		},
		...props.more,
	];
	const actions = () => (props.instead.length > 0 ? props.instead : textActions());
	const close = () => {
		props.onClose();
		focusDocument();
	};
	const choose = (action: MenuAction) => {
		close();
		action.run?.();
	};
	const onOutside = (event: PointerEvent) => {
		if (!root?.contains(event.target as Node)) props.onClose();
	};
	onMount(() => document.addEventListener("pointerdown", onOutside));
	onCleanup(() => document.removeEventListener("pointerdown", onOutside));
	return (
		<div
			ref={root}
			class="text-menu"
			role="none"
			style={{ left: `${props.at?.x ?? 0}px`, top: `${props.at?.y ?? 0}px` }}
			onKeyDown={(event) => event.key === "Tab" && props.onClose()}
		>
			<MenuList
				label={t("document.menu")}
				actions={actions()}
				open={props.at !== null}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}

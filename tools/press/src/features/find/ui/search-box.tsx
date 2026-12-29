import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect } from "solid-js";
import { runCommand } from "../../../model/command-actions.ts";
import { navigationQuery } from "../../../model/navigation.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import { boxWanted, paneOptions, setBoxWanted } from "../state.ts";
import "./search-box.css";

/** The box that searches as the user types. Enter goes to the next result, and Escape empties it or, once empty, goes back to the document. */
export function SearchBox(props: { session: HeadlessSession }) {
	let input: HTMLInputElement | undefined;
	const search = (text: string) => void runCommand(props.session, "edit.search", { text });
	createEffect(() => {
		if (!boxWanted()) return;
		input?.focus();
		input?.select();
		setBoxWanted(false);
	});
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.isComposing || !["Enter", "Escape"].includes(event.key)) return;
		event.preventDefault();
		if (event.key === "Enter") void runCommand(props.session, "edit.search-next");
		else if (navigationQuery() === "") focusDocument();
		else search("");
	};
	return (
		<div class="search-box">
			<input
				ref={input}
				type="text"
				autocomplete="off"
				spellcheck={false}
				aria-label={t("find.search")}
				placeholder={t("find.search")}
				value={navigationQuery()}
				onInput={(event) => search(event.currentTarget.value)}
				onKeyDown={onKeyDown}
			/>
			<MenuButton label={t("find.options")} actions={paneOptions()} isArrow={true} />
		</div>
	);
}

import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { ChevronDown, ChevronUp, X } from "lucide-solid";
import { createEffect, createUniqueId, on, Show } from "solid-js";
import { type CommandState, commandActions, runCommand } from "../../../model/command-actions.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import { closePane, paneCalls, query, searchOptions, type searchState } from "../state.ts";
import { ResultsList } from "./results-list.tsx";
import "./navigation-pane.css";

/** What the pane shows of the session's state. */
interface PaneState extends CommandState {
	readonly search: ReturnType<typeof searchState>;
}

/** The box that searches as the user types. Enter goes to the next result, and Escape empties it or, once empty, goes back to the document. */
function SearchBox(props: { session: HeadlessSession }) {
	let input: HTMLInputElement | undefined;
	const search = (text: string) => void runCommand(props.session, "edit.search", { text });
	const showBox = () => {
		input?.focus();
		input?.select();
	};
	createEffect(on(paneCalls, showBox));
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.isComposing || !["Enter", "Escape"].includes(event.key)) return;
		event.preventDefault();
		if (event.key === "Enter") void runCommand(props.session, "edit.search-next");
		else if (query() === "") focusDocument();
		else search("");
	};
	return (
		<div class="navigation-pane__search">
			<input
				ref={input}
				type="text"
				autocomplete="off"
				spellcheck={false}
				aria-label={t("find.search")}
				placeholder={t("find.search")}
				value={query()}
				onInput={(event) => search(event.currentTarget.value)}
				onKeyDown={onKeyDown}
			/>
			<MenuButton label={t("find.options")} actions={searchOptions()} isArrow={true} />
		</div>
	);
}

/** The Navigation pane: the search box, and the results of the search with the buttons that go through them. */
export function NavigationPane(props: { session: HeadlessSession; state: PaneState }) {
	const id = createUniqueId();
	const count = () => props.state.search.results.length;
	const actions = () => {
		const { plain } = commandActions(props.session, props.state);
		return {
			previous: plain("edit.search-previous", t("find.previous-result")),
			next: plain("edit.search-next", t("find.next-result")),
		};
	};
	const close = () => {
		closePane();
		focusDocument();
	};
	const found = () => {
		if (query() === "") return "";
		return count() === 0 ? t("find.no-matches") : t("find.result-count", { count: count() });
	};
	return (
		<section class="navigation-pane" aria-labelledby={`${id}-title`}>
			<div class="panel-header">
				<h2 id={`${id}-title`}>{t("find.navigation")}</h2>
				<IconButton
					name={t("find.close")}
					action={{ label: t("find.close"), run: close }}
					icon={X}
				/>
			</div>
			<SearchBox session={props.session} />
			<DialogTabs
				id={id}
				labelledBy={`${id}-title`}
				tabs={[{ key: "results", label: t("find.results") }]}
				chosen="results"
				onChoose={() => undefined}
			/>
			<div
				id={`${id}-panel`}
				class="navigation-pane__results"
				role="tabpanel"
				aria-labelledby={`${id}-results`}
			>
				<div class="navigation-pane__found">
					<p role="status">{found()}</p>
					<IconButton
						name={t("find.previous-result")}
						action={actions().previous}
						icon={ChevronUp}
					/>
					<IconButton name={t("find.next-result")} action={actions().next} icon={ChevronDown} />
				</div>
				<Show when={count() > 0}>
					<ResultsList session={props.session} count={count()} />
				</Show>
			</div>
		</section>
	);
}

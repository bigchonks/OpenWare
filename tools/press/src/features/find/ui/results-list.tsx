import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createUniqueId, Index, Show } from "solid-js";
import { runCommand } from "../../../model/command-actions.ts";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import { resultsShown, selectedResult } from "../state.ts";
import "./results-list.css";

/** The most results the list shows at once: those around the selected one, a block at a time. */
const MOST_SHOWN = 500;

/** The commands that the arrow keys run in the list. */
const KEYS: Readonly<Record<string, string>> = {
	ArrowDown: "edit.search-next",
	ArrowUp: "edit.search-previous",
};

/** The results of the pane's search, each with the text around the match. */
export function ResultsList(props: { session: HeadlessSession; count: number }) {
	const id = createUniqueId();
	const chosen = createMemo(selectedResult);
	const first = createMemo(() => MOST_SHOWN * Math.floor(Math.max(0, chosen()) / MOST_SHOWN));
	const shown = createMemo(() => resultsShown(first(), first() + MOST_SHOWN));
	const onKeyDown = (event: KeyboardEvent) => {
		const command = KEYS[event.key];
		if (command === undefined) return;
		event.preventDefault();
		void runCommand(props.session, command);
	};
	return (
		<>
			<Show when={props.count > MOST_SHOWN}>
				<p class="results-list__part">
					{t("find.shown", { first: first() + 1, last: first() + shown().length })}
				</p>
			</Show>
			<div
				class="results-list"
				role="listbox"
				tabIndex={0}
				aria-label={t("find.results")}
				aria-activedescendant={chosen() < 0 ? undefined : `${id}-${chosen()}`}
				onKeyDown={onKeyDown}
			>
				<Index each={shown()}>
					{(result, index) => (
						<ListOption
							id={`${id}-${first() + index}`}
							class="results-list__result"
							isActive={first() + index === chosen()}
							onChoose={() => void runCommand(props.session, "text.select", { ...result().range })}
						>
							{result().snippet.before}
							<strong>{result().snippet.match}</strong>
							{result().snippet.after}
						</ListOption>
					)}
				</Index>
			</div>
		</>
	);
}

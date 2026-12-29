import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { ChevronDown, ChevronUp } from "lucide-solid";
import { Show } from "solid-js";
import { type CommandState, commandActions } from "../../../model/command-actions.ts";
import { navigationQuery } from "../../../model/navigation.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import type { searchState } from "../state.ts";
import { ResultsList } from "./results-list.tsx";
import "./results-panel.css";

/** What the panel shows of the session's state. */
interface PanelState extends CommandState {
	readonly search: ReturnType<typeof searchState>;
}

/** The Results tab of the Navigation pane: how much was found, the buttons that go through it, and the list. */
export function ResultsPanel(props: { session: HeadlessSession; state: PanelState }) {
	const count = () => props.state.search.results.length;
	const actions = () => {
		const { plain } = commandActions(props.session, props.state);
		return {
			previous: plain("edit.search-previous", t("find.previous-result")),
			next: plain("edit.search-next", t("find.next-result")),
		};
	};
	const found = () => {
		if (navigationQuery() === "") return "";
		return count() === 0 ? t("find.no-matches") : t("find.result-count", { count: count() });
	};
	return (
		<>
			<div class="results-panel__found">
				<p role="status">{found()}</p>
				<IconButton name={t("find.previous-result")} action={actions().previous} icon={ChevronUp} />
				<IconButton name={t("find.next-result")} action={actions().next} icon={ChevronDown} />
			</div>
			<Show when={count() > 0}>
				<ResultsList session={props.session} count={count()} />
			</Show>
		</>
	);
}

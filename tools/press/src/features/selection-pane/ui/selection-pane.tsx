import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, For, onMount, Show } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { TaskPane } from "../../../shared/ui/task-pane.tsx";
import { t } from "../../../text.ts";
import { closeSelectionPane, paneButtons, paneItems } from "../state.ts";
import { ObjectList } from "./object-list.tsx";
import "./selection-pane.css";

/** The Selection pane of the side panel: the objects of the page from front to back, to select, name, show, hide and reorder. It has the focus as it opens. */
export function SelectionPane(props: { session: HeadlessSession; state: CommandState }) {
	let pane: HTMLElement | undefined;
	const items = createMemo(paneItems);
	onMount(() => pane?.focus());
	return (
		<TaskPane
			class="selection-pane"
			title={t("selection-pane.title")}
			closeName={t("selection-pane.close")}
			onReady={(made) => {
				pane = made;
			}}
			onClose={() => closeSelectionPane(props.session)}
		>
			<div class="selection-pane__buttons">
				<For each={paneButtons(props.session, props.state)}>
					{(action) => (
						<button type="button" disabled={action.disabled} onClick={() => action.run?.()}>
							{action.label}
						</button>
					)}
				</For>
			</div>
			<Show
				when={items().length > 0}
				fallback={<p class="selection-pane__none">{t("selection-pane.none")}</p>}
			>
				<ObjectList session={props.session} items={items()} />
			</Show>
		</TaskPane>
	);
}

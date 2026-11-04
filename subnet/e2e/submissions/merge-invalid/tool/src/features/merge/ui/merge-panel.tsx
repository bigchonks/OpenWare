import type { Suite } from "@suite/tool-sdk";
import { For, Show } from "solid-js";
import { createMergeState } from "../state.ts";
import { MergeRow } from "./merge-row.tsx";
import "./merge-panel.css";

export function MergePanel(props: { suite: Suite }) {
	const state = createMergeState(props.suite);

	return (
		<section class="merge-panel" aria-labelledby="merge-heading">
			<h2 id="merge-heading">Merge PDFs</h2>
			<div class="merge-panel__actions">
				<button type="button" onClick={() => void state.add()}>
					Add PDFs
				</button>
				<button
					type="button"
					onClick={() => void state.merge()}
					disabled={state.items().length < 2 || state.busy()}
				>
					Merge
				</button>
			</div>
			<Show when={state.unreadable().length > 0}>
				<p class="merge-panel__error" role="alert">
					{state.unreadable().join(", ")} {state.unreadable().length === 1 ? "is" : "are"} not a
					readable PDF and {state.unreadable().length === 1 ? "was" : "were"} not added.
				</p>
			</Show>
			<Show when={state.items().length > 0} fallback={<p>No files added yet.</p>}>
				<ol aria-label="Files to merge">
					<For each={state.items()}>
						{(item, index) => (
							<MergeRow
								item={item}
								first={index() === 0}
								last={index() === state.items().length - 1}
								onMove={(offset) => state.move(item, offset)}
								onRemove={() => state.remove(item)}
							/>
						)}
					</For>
				</ol>
			</Show>
		</section>
	);
}

import type { Suite } from "@suite/tool-sdk";
import { For, Show } from "solid-js";
import { createMergeState } from "../state.ts";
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
			<Show when={state.items().length > 0} fallback={<p>No files added yet.</p>}>
				<ol aria-label="Files to merge">
					<For each={state.items()}>
						{(item, index) => (
							<li>
								<span>
									{item.name}, {item.pages} {item.pages === 1 ? "page" : "pages"}
								</span>
								<button
									type="button"
									aria-label={`Move ${item.name} up`}
									disabled={index() === 0}
									onClick={() => state.move(index(), index() - 1)}
									class="merge-panel__icon merge-panel__icon--up"
								/>
								<button
									type="button"
									aria-label={`Move ${item.name} down`}
									disabled={index() === state.items().length - 1}
									onClick={() => state.move(index(), index() + 1)}
									class="merge-panel__icon merge-panel__icon--down"
								/>
								<button
									type="button"
									aria-label={`Remove ${item.name}`}
									onClick={() => state.remove(index())}
									class="merge-panel__icon merge-panel__icon--remove"
								/>
							</li>
						)}
					</For>
				</ol>
			</Show>
		</section>
	);
}

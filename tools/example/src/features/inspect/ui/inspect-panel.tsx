import type { Suite } from "@suite/tool-sdk";
import { For, onMount, Show } from "solid-js";
import { formatBytes } from "../../../shared/format-bytes.ts";
import { createInspectState } from "../state.ts";
import "./inspect-panel.css";

export function InspectPanel(props: { suite: Suite }) {
	const state = createInspectState(props.suite);
	onMount(() => void state.load());

	return (
		<section class="inspect-panel" aria-labelledby="inspect-heading">
			<h2 id="inspect-heading">Inspect files</h2>
			<div class="inspect-panel__actions">
				<button type="button" onClick={() => void state.inspect()} disabled={state.busy()}>
					Open files
				</button>
				<button
					type="button"
					onClick={() => void state.saveReport()}
					disabled={state.history().length === 0}
				>
					Save report
				</button>
				<button
					type="button"
					onClick={() => void state.clear()}
					disabled={state.history().length === 0}
				>
					Clear
				</button>
			</div>
			<Show when={state.history().length > 0} fallback={<p>No files inspected yet.</p>}>
				<table>
					<thead>
						<tr>
							<th scope="col">Name</th>
							<th scope="col">Size</th>
							<th scope="col">Adler-32</th>
						</tr>
					</thead>
					<tbody>
						<For each={state.history()}>
							{(item) => (
								<tr>
									<td>{item.name}</td>
									<td>{formatBytes(item.size)}</td>
									<td>
										<code>{item.checksum}</code>
									</td>
								</tr>
							)}
						</For>
					</tbody>
				</table>
			</Show>
		</section>
	);
}

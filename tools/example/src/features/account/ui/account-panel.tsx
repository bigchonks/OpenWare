import type { Suite } from "@suite/tool-sdk";
import { For, onMount, Show } from "solid-js";
import { formatBytes } from "../../../shared/format-bytes.ts";
import { planLabel } from "../logic/plan-label.ts";
import { createAccountState } from "../state.ts";

export function AccountPanel(props: { suite: Suite }) {
	const state = createAccountState(props.suite);
	onMount(() => void state.load());

	return (
		<section class="account-panel" aria-labelledby="account-heading">
			<h2 id="account-heading">Account and cloud</h2>
			<p data-testid="plan">{planLabel(state.user())}</p>
			<p data-testid="theme">Theme: {state.themeMode()}</p>
			<Show when={state.cloudAllowed()} fallback={<p>Cloud storage needs the Suite plan.</p>}>
				<p>Cloud storage is included in your plan.</p>
			</Show>
			<div class="account-panel__actions">
				<button type="button" onClick={() => void state.saveNote()}>
					Save note to cloud
				</button>
				<button type="button" onClick={() => void state.openNote()}>
					Open from cloud
				</button>
				<button type="button" onClick={() => void state.render()}>
					Queue render
				</button>
			</div>
			<Show when={state.opened()}>{(text) => <p data-testid="opened">{text()}</p>}</Show>
			<ul aria-label="Cloud files">
				<For each={state.files()}>
					{(file) => (
						<li>
							{file.name} ({formatBytes(file.size)})
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}

import type { Suite } from "@suite/tool-sdk";
import { Show } from "solid-js";
import { createReverseState } from "../state.ts";
import "./reverse-panel.css";

export function ReversePanel(props: { suite: Suite }) {
	const state = createReverseState(props.suite);

	return (
		<section class="reverse-panel" aria-labelledby="reverse-heading">
			<h2 id="reverse-heading">Reverse page order</h2>
			<div class="reverse-panel__actions">
				<button type="button" onClick={() => void state.open()}>
					Choose PDF to reverse
				</button>
				<Show when={state.file()}>
					{(file) => (
						<button type="button" onClick={() => void state.save()}>
							Reverse {file().name} and save
						</button>
					)}
				</Show>
			</div>
			<p role="status">{state.message()}</p>
		</section>
	);
}

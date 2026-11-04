import type { Suite } from "@suite/tool-sdk";
import { createSignal, Show } from "solid-js";
import { createSplitState } from "../state.ts";
import "./split-panel.css";

export function SplitPanel(props: { suite: Suite }) {
	const state = createSplitState(props.suite);
	const [list, setList] = createSignal("");

	return (
		<section class="split-panel" aria-labelledby="split-heading">
			<h2 id="split-heading">Extract pages</h2>
			<button type="button" onClick={() => void state.open()}>
				Choose PDF to split
			</button>
			<Show when={state.source()}>
				{(source) => (
					<div class="split-panel__form">
						<p>
							{source().name}, {source().pages} {source().pages === 1 ? "page" : "pages"}
						</p>
						<label>
							Pages to extract
							<input value={list()} onInput={(event) => setList(event.currentTarget.value)} />
						</label>
						<button type="button" onClick={() => void state.extract(list())}>
							Extract
						</button>
					</div>
				)}
			</Show>
			<p class="split-panel__message" role="status">
				{state.message()}
			</p>
		</section>
	);
}

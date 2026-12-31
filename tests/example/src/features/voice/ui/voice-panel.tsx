import type { Openware } from "@openware/tool-sdk";
import { createSignal, For, onMount, Show } from "solid-js";
import { createVoiceState } from "../state.ts";
import "./voice-panel.css";

/** Records from a microphone and says how long and how loud. */
export function VoicePanel(props: { openware: Openware }) {
	const state = createVoiceState(props.openware);
	const [chosen, setChosen] = createSignal<string>();
	onMount(() => void state.load());
	return (
		<section class="voice-panel" aria-labelledby="voice-heading">
			<div class="panel-header">
				<h2 id="voice-heading">Voice</h2>
			</div>
			<label class="field">
				Microphone
				<select onChange={(event) => setChosen(event.currentTarget.value)}>
					<For each={state.microphones().names}>{(name) => <option>{name}</option>}</For>
				</select>
			</label>
			<div class="voice-panel__actions">
				<button
					type="button"
					disabled={state.recording()}
					onClick={() => void state.record(chosen())}
				>
					Record
				</button>
				<button type="button" disabled={!state.recording()} onClick={() => void state.stop()}>
					Stop
				</button>
			</div>
			<p role="status">
				{state.recording() ? "Recording" : "Recorded"} {state.heard().seconds.toFixed(1)} s, peak{" "}
				{state.heard().loudest.toFixed(2)}
			</p>
			<Show when={state.error()}>
				{(message) => (
					<p role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
		</section>
	);
}

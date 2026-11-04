import type { Suite } from "@suite/tool-sdk";
import { For, Show } from "solid-js";
import { createRotateState } from "../state.ts";
import "./rotate-panel.css";

const ANGLES = [
	{ value: 90, label: "90 degrees clockwise" },
	{ value: 180, label: "180 degrees" },
	{ value: 270, label: "90 degrees counterclockwise" },
];

export function RotatePanel(props: { suite: Suite }) {
	const state = createRotateState(props.suite);

	return (
		<section class="rotate-panel" aria-labelledby="rotate-heading">
			<h2 id="rotate-heading">Rotate pages</h2>
			<button type="button" onClick={() => void state.open()}>
				Choose PDF to rotate
			</button>
			<Show when={state.source()}>
				{(source) => (
					<div class="rotate-panel__options">
						<fieldset>
							<legend>Pages of {source().name} to rotate</legend>
							<For each={state.chosen()}>
								{(on, index) => (
									<label>
										<input
											type="checkbox"
											checked={on}
											onChange={(event) => state.choose(index(), event.currentTarget.checked)}
										/>
										Page {index() + 1}
									</label>
								)}
							</For>
						</fieldset>
						<label>
							Angle
							<select
								value={state.angle()}
								onChange={(event) => state.setAngle(Number(event.currentTarget.value))}
							>
								<For each={ANGLES}>
									{(angle) => <option value={angle.value}>{angle.label}</option>}
								</For>
							</select>
						</label>
						<button type="button" onClick={() => void state.save()}>
							Rotate and save
						</button>
					</div>
				)}
			</Show>
			<p role="status">{state.message()}</p>
		</section>
	);
}

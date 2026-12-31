import { Index, Show } from "solid-js";
import { others } from "../state.ts";
import "./others-marks.css";

/** The initials of the other people whose current slide has its part at `slide`, each in their colour. */
export function OthersMarks(props: { slide: string }) {
	const here = () => others().filter(({ slide }) => slide.path === props.slide);
	return (
		<Show when={here().length > 0}>
			<div class="others-marks" aria-hidden="true">
				<Index each={here()}>
					{(other) => (
						<span class="other-initial" style={{ "--person": other().colour }}>
							{[...other().name][0]?.toUpperCase()}
						</span>
					)}
				</Index>
			</div>
		</Show>
	);
}

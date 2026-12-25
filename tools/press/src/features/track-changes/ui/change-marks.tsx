import { createMemo, Index, Show } from "solid-js";
import type { PlacedLine } from "../../../model/layout.ts";
import { points } from "../../../shared/points.ts";
import { barPlace, changeAreas } from "../state.ts";
import "./change-marks.css";

/** Shows the tracked changes in a line: insertions underlined and deletions struck through in their author's colour, and a bar in the margin. */
export function ChangeMarks(props: { placed: PlacedLine }) {
	const areas = createMemo(() => changeAreas(props.placed));
	return (
		<>
			<Show when={areas().length > 0}>
				<span
					class="change-marks__bar"
					style={{
						left: points(barPlace(props.placed)),
						height: points(props.placed.box.line.height),
					}}
				/>
			</Show>
			<Index each={areas()}>
				{(area) => (
					<fieldset
						class="change-marks__change"
						aria-label={area().name}
						style={{
							left: points(area().left),
							width: points(area().width),
							top: points(area().top),
							height: points(area().size),
							color: `var(--openware-${area().colour})`,
						}}
					>
						<Show when={area().kindName} fallback={<ChangeLine line={area().line} />}>
							{(name) => (
								<fieldset class="change-marks__kind" aria-label={name()}>
									<ChangeLine line={area().line} />
								</fieldset>
							)}
						</Show>
					</fieldset>
				)}
			</Index>
		</>
	);
}

/** The line under inserted text, or through deleted text. Text whose formatting changed has none. */
function ChangeLine(props: { line: "under" | "through" | "none" }) {
	return (
		<Show when={props.line !== "none"}>
			<span
				class="change-marks__line"
				classList={{ "change-marks__line--deleted": props.line === "through" }}
			/>
		</Show>
	);
}

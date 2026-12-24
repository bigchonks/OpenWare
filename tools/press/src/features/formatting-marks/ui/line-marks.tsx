import { Anchor } from "lucide-solid";
import { createMemo, Index, Show } from "solid-js";
import { formattingMarks } from "../../../model/formatting-marks.ts";
import type { PlacedLine } from "../../../model/layout.ts";
import { view } from "../../../model/view.ts";
import { points } from "../../../shared/points.ts";
import { breaksOfLine, marksOfLine } from "../state.ts";
import "./line-marks.css";

/** The size of an anchor, and how far it stands from the column's left edge, in points. */
const ANCHOR_SIZE = 10;
const ANCHOR_DISTANCE = 16;
/** The size of a break's name in points. */
const NAME_SIZE = 8;
/** How far below the baseline hidden text is underlined, in points. */
const UNDERLINE_DISTANCE = 1.5;

/** The marks themselves, placed from the left edge of the line's column and from its top. */
function Marks(props: { placed: PlacedLine }) {
	const line = () => props.placed.box.line;
	const marks = createMemo(() =>
		formattingMarks() ? marksOfLine(props.placed) : breaksOfLine(props.placed),
	);
	return (
		<span class="line-marks" aria-hidden="true">
			<span class="line-marks__row">
				<span class="line-marks__strut" style={{ height: points(line().baseline) }} />
				<Index each={marks().characters}>
					{(mark) => (
						<span
							class="line-marks__character"
							style={{
								left: points(mark().left),
								top: points(-mark().shift),
								width: points(mark().width),
								"margin-right": points(-mark().width),
								"font-size": points(mark().size),
							}}
						>
							{mark().symbol}
						</span>
					)}
				</Index>
			</span>
			<Index each={marks().hidden}>
				{(span) => (
					<span
						class="line-marks__hidden"
						style={{
							left: points(span().left),
							top: points(line().baseline + UNDERLINE_DISTANCE),
							width: points(span().width),
						}}
					/>
				)}
			</Index>
			<Index each={marks().breaks}>
				{(mark) => (
					<span
						class="line-marks__break"
						classList={{ "line-marks__break--section": mark().isSection }}
						style={{
							left: points(mark().left),
							width: points(mark().width),
							height: points(line().height),
							"font-size": points(NAME_SIZE),
						}}
					>
						{mark().name}
					</span>
				)}
			</Index>
			<Show when={marks().hasAnchor}>
				<span
					class="line-marks__anchor"
					style={{
						left: points(-Math.min(ANCHOR_DISTANCE, props.placed.left)),
						top: points(line().baseline - ANCHOR_SIZE),
						width: points(ANCHOR_SIZE),
						height: points(ANCHOR_SIZE),
					}}
				>
					<Anchor size="100%" strokeWidth={1.5} />
				</span>
			</Show>
		</span>
	);
}

/** What a line shows on top of its text while formatting marks are on: all its marks, or in Draft without them its breaks. */
export function LineMarks(props: { placed: PlacedLine }) {
	return (
		<Show when={formattingMarks() || view() === "draft"}>
			<Marks placed={props.placed} />
		</Show>
	);
}

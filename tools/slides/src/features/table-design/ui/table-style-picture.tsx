import { createMemo, createUniqueId, For, Show } from "solid-js";
import type { DrawnCell } from "../../../model/table.ts";
import type { PredefinedStyle } from "../../../model/table-styles.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { svgPaint } from "../../../shared/svg-paint.ts";
import { GradientPaint } from "../../../shared/ui/gradient-paint.tsx";
import { styleSample } from "../state.ts";
import "./table-style-picture.css";

/** The size of a cell. */
const CELL = { width: 10, height: 7 };

/** How much thinner lines are drawn than on the slide, as the table is much smaller. */
const LINE_SCALE = 0.5;

/** A cell of the sample: its fill, its borders, and a dash in place of its text. */
function SampleCell(props: { cell: DrawnCell }) {
	const left = () => (props.cell.column - 1) * CELL.width;
	const top = () => (props.cell.row - 1) * CELL.height;
	const lines = () => {
		const [right, bottom] = [left() + CELL.width, top() + CELL.height];
		const { borders } = props.cell;
		return [
			{ line: borders.left, path: `M${left()} ${top()}V${bottom}` },
			{ line: borders.right, path: `M${right} ${top()}V${bottom}` },
			{ line: borders.top, path: `M${left()} ${top()}H${right}` },
			{ line: borders.bottom, path: `M${left()} ${bottom}H${right}` },
		];
	};
	const text = () => props.cell.text.paragraphs[0]?.end.colour;
	return (
		<>
			<Show when={props.cell.fill.colour}>
				{(colour) => (
					<rect
						x={left()}
						y={top()}
						width={CELL.width}
						height={CELL.height}
						style={{ fill: cssColour(colour()) }}
					/>
				)}
			</Show>
			<For each={lines()}>
				{({ line, path }) => (
					<Show when={line.colour}>
						{(colour) => (
							<path
								d={path}
								style={{
									stroke: cssColour(colour()),
									"stroke-width": `${line.width * LINE_SCALE}px`,
								}}
							/>
						)}
					</Show>
				)}
			</For>
			<Show when={text()}>
				{(colour) => (
					<path
						d={`M${left() + 3} ${top() + CELL.height / 2}h4`}
						style={{ stroke: cssColour(colour()), "stroke-width": "1px" }}
					/>
				)}
			</Show>
		</>
	);
}

/** A small table in one of the gallery's styles, in the colours of the current slide. */
export function TableStylePicture(props: { style: PredefinedStyle }) {
	const id = createUniqueId();
	const sample = createMemo(() => styleSample(props.style));
	return (
		<Show when={sample()}>
			{(table) => (
				<svg class="table-style-picture" viewBox="-2 -2 54 39" aria-hidden="true">
					<Show when={table().background.gradient}>
						{(gradient) => <GradientPaint id={id} gradient={gradient()} />}
					</Show>
					<rect width="50" height="35" style={{ fill: svgPaint(table().background, id) }} />
					<For each={table().cells.flat()}>{(cell) => <SampleCell cell={cell} />}</For>
				</svg>
			)}
		</Show>
	);
}

import { For } from "solid-js";
import { borderThickness } from "../../../model/border-parts.ts";
import { borderStrokes } from "../../../model/border-strokes.ts";
import { LINE_STYLES, type LineStyle, lineValue } from "../../../model/box-elements.ts";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import "./line-styles.css";

const INK = "#000000";
/** The size of a sample, which the widest line has room in. */
const [WIDTH, HEIGHT] = [180, 12];

/** A line drawn as it looks, in the colour of the text around it. */
function LineSample(props: { style: LineStyle }) {
	const strokes = () => {
		const style = lineValue(props.style);
		const lineWidth = 1.5;
		const width = lineWidth * borderThickness(style);
		const look = { colour: INK, colourName: INK, hasShadow: false, isFrame: false };
		const area = { left: 0, top: HEIGHT / 2, width: WIDTH, height: 0 };
		return borderStrokes(area, { top: { style, lineWidth, width, ...look } });
	};
	return (
		<svg
			class="line-styles__sample"
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			preserveAspectRatio="xMinYMid meet"
			aria-hidden="true"
		>
			<For each={strokes()}>
				{(stroke) => (
					<path
						classList={{ "line-styles__lit": stroke.colour !== INK }}
						d={stroke.path}
						stroke-width={stroke.width}
						stroke-dasharray={stroke.dashes.join(" ")}
					/>
				)}
			</For>
		</svg>
	);
}

/** The lines that a border can be drawn with, each as it looks. */
export function LineStyles(props: {
	/** The chosen one, or null where it differs in what is selected. */
	chosen: LineStyle | null;
	onChoose: (style: LineStyle) => void;
}) {
	const at = () => (props.chosen === null ? -1 : LINE_STYLES.indexOf(props.chosen));
	const choose = (index: number) => {
		const style = LINE_STYLES[index];
		if (style !== undefined) props.onChoose(style);
	};
	return (
		<LabelledList
			label={t("borders.style")}
			labelClass="line-styles__label"
			class="line-styles__list"
			count={LINE_STYLES.length}
			at={at()}
			onMove={choose}
		>
			{(optionId) => (
				<For each={LINE_STYLES}>
					{(style, index) => (
						<ListOption
							id={optionId(index())}
							class="line-styles__line"
							isActive={index() === at()}
							onChoose={() => choose(index())}
						>
							{t(`borders.line-${style}`)}
							<LineSample style={style} />
						</ListOption>
					)}
				</For>
			)}
		</LabelledList>
	);
}

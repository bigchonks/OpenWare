import { For, Show } from "solid-js";
import { borderStrokes } from "../../../model/border-strokes.ts";
import { boxPreview, type SharedBox, TEXT_SIDES } from "../../../model/box-settings.ts";
import { currentDocument } from "../../../model/document.ts";
import { currentLayout } from "../../../model/state.ts";
import { t } from "../../../text.ts";
import "./box-preview.css";

/** The paper that shows, and the box on it, in points. */
const PAPER = { width: 160, height: 104 };
const BOX = { left: 28, top: 22, width: 104, height: 60 };
const MIDDLE = BOX.top + BOX.height / 2;

/** The lines of text, as bars: how far from the top each is, and how wide. */
const TEXT = [
	{ top: 32, width: 84 },
	{ top: 42, width: 64 },
	{ top: 58, width: 84 },
	{ top: 68, width: 48 },
] as const;
const BAR = 4;

/** The side of the box that a point of the paper, in points, is nearest to. */
function nearestSide(left: number, top: number): (typeof TEXT_SIDES)[number] {
	const distances = {
		top: Math.abs(top - BOX.top),
		bottom: Math.abs(top - BOX.top - BOX.height),
		left: Math.abs(left - BOX.left),
		right: Math.abs(left - BOX.left - BOX.width),
	};
	const [first = "top"] = TEXT_SIDES.toSorted((one, other) => distances[one] - distances[other]);
	return first;
}

/** A picture of a paragraph with the dialog's borders and shading. A press beside one of its sides hands on that side. */
export function BoxPreview(props: {
	settings: SharedBox;
	/** Whether a line parts what it is for. */
	hasInside: boolean;
	onPress?: ((side: (typeof TEXT_SIDES)[number]) => void) | undefined;
}) {
	const look = () => boxPreview(props.settings, currentDocument().looks.theme);
	const paper = () => currentLayout().pages[0]?.paper;
	const strokes = () => {
		const { borders, between } = look();
		const line = { ...BOX, top: MIDDLE, height: 0 };
		const inside = props.hasInside ? borderStrokes(line, { top: between }) : [];
		return [...borderStrokes(BOX, borders), ...inside];
	};
	const onPointerDown = ({ currentTarget, clientX, clientY }: PointerEvent) => {
		if (!(currentTarget instanceof SVGSVGElement)) return;
		const place = new DOMPoint(clientX, clientY).matrixTransform(
			currentTarget.getScreenCTM()?.inverse(),
		);
		props.onPress?.(nearestSide(place.x, place.y));
	};
	return (
		<svg
			class="box-preview"
			viewBox={`0 0 ${PAPER.width} ${PAPER.height}`}
			role="img"
			aria-label={t("borders.preview")}
			style={{ color: paper()?.text }}
			onPointerDown={onPointerDown}
		>
			<rect width={PAPER.width} height={PAPER.height} fill={paper()?.background} />
			<Show when={look().fill}>{(fill) => <rect {...boxPlace()} fill={fill()} />}</Show>
			<For each={TEXT}>
				{({ top, width }) => (
					<rect class="box-preview__text" x={BOX.left + 10} y={top} width={width} height={BAR} />
				)}
			</For>
			<g class="box-preview__lines">
				<For each={strokes()}>
					{(stroke) => (
						<path
							d={stroke.path}
							stroke={stroke.colour}
							stroke-width={stroke.width}
							stroke-dasharray={stroke.dashes.join(" ")}
						/>
					)}
				</For>
			</g>
		</svg>
	);
}

function boxPlace() {
	return { x: BOX.left, y: BOX.top, width: BOX.width, height: BOX.height };
}

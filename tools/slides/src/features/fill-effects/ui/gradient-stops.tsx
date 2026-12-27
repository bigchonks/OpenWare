import { createSignal, Index } from "solid-js";
import type { Gradient } from "../../../model/fill.ts";
import type { StopSettings } from "../../../model/gradient-settings.ts";
import { t } from "../../../text.ts";
import { GradientPicture } from "./gradient-picture.tsx";
import "./gradient-stops.css";

/** How far each key moves a stop, in percent. */
const KEY_STEPS: Readonly<Record<string, number>> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
	PageDown: -10,
	PageUp: 10,
	Home: -100,
	End: 100,
};

function onBar(position: number): number {
	return Math.min(100, Math.max(0, Math.round(position)));
}

/** The bar of a gradient with a mark for each stop, which a click chooses, and dragging or the arrow keys move. */
export function GradientStops(props: {
	gradient: Gradient;
	stops: readonly StopSettings[];
	/** The place of the chosen stop among them. */
	chosen: number;
	onChoose: (index: number) => void;
	onMove: (position: number) => void;
}) {
	let bar: HTMLFieldSetElement | undefined;
	/** Where the chosen stop is dragged to, or null while none is. */
	const [dragged, setDragged] = createSignal<number | null>(null);
	const positionOf = (index: number) => {
		const own = props.stops[index]?.position ?? 0;
		return index === props.chosen ? (dragged() ?? own) : own;
	};
	const drag = (event: PointerEvent & { currentTarget: HTMLElement }) => {
		if (bar === undefined || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
		const { left, width } = bar.getBoundingClientRect();
		setDragged(onBar(((event.clientX - left) / width) * 100));
	};
	const drop = () => {
		const position = dragged();
		if (position !== null) props.onMove(position);
		setDragged(null);
	};
	const press = (event: KeyboardEvent, index: number) => {
		const step = KEY_STEPS[event.key];
		if (step === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		props.onMove(onBar(positionOf(index) + step));
	};
	return (
		<fieldset ref={bar} class="gradient-stops" aria-label={t("fill-effects.stops")}>
			<GradientPicture gradient={{ ...props.gradient, angle: 0 }} />
			<Index each={props.stops}>
				{(_, index) => (
					<span
						class="gradient-stops__stop"
						classList={{ "gradient-stops__stop--chosen": index === props.chosen }}
						role="slider"
						tabIndex={0}
						aria-label={t("fill-effects.stop", { number: index + 1 })}
						aria-valuemin="0"
						aria-valuemax="100"
						aria-valuenow={positionOf(index)}
						style={{ left: `${positionOf(index)}%` }}
						onFocus={() => props.onChoose(index)}
						onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
						onPointerMove={drag}
						onPointerUp={drop}
						onPointerCancel={() => setDragged(null)}
						onKeyDown={(event) => press(event, index)}
					/>
				)}
			</Index>
		</fieldset>
	);
}

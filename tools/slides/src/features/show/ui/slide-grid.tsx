import { type Component, createSignal, For, onMount } from "solid-js";
import { presentation, slideName, slides } from "../../../model/document.ts";
import type { SlideDrawing } from "../../../model/presentation.ts";
import { watchSize } from "../../../model/watch-size.ts";
import { stepOf } from "../../../shared/step-of.ts";
import { t } from "../../../text.ts";
import { shownPosition } from "../state.ts";
import "./slide-grid.css";

/** The width, in pixels, below which a row has fewer pictures, as on a phone. */
const NARROW = 720;

/** What the grid keeps free beside the pictures of a row, in pixels: its padding and gaps, and the padding of each slide. */
function aroundPictures(columns: number): number {
	return 48 + 16 * (columns - 1) + 16 * columns;
}

/** Every slide's picture, to choose the one that the show goes to. The arrow keys move between them, and Escape closes the grid. */
export function SlideGrid(props: {
	slideView: Component<{ slide: SlideDrawing; scale: number }>;
	onChoose: (slide: number) => void;
	onClose: () => void;
}) {
	const [width, setWidth] = createSignal(0);
	let grid: HTMLFieldSetElement | undefined;
	const columns = () => (width() < NARROW ? 2 : 4);
	const scale = () => {
		const slideWidth = presentation()?.size.width || 1;
		return Math.max(0, (width() - aroundPictures(columns())) / columns() / slideWidth);
	};
	const buttonAt = (index: number) => grid?.querySelectorAll("button")[index];

	const onKeyDown = (event: KeyboardEvent): void => {
		if (event.key === "Escape") {
			event.preventDefault();
			props.onClose();
			return;
		}
		const step = stepOf(event.key, columns());
		if (step === undefined) return;
		event.preventDefault();
		const buttons = [...(grid?.querySelectorAll("button") ?? [])];
		const focused = buttons.findIndex((button) => button.matches(":focus"));
		buttonAt(focused + step)?.focus();
	};
	watchSize(
		() => grid,
		({ clientWidth }) => setWidth(clientWidth),
	);
	onMount(() => buttonAt(shownPosition() - 1)?.focus());

	return (
		<fieldset
			ref={grid}
			class="slide-grid"
			style={{ "grid-template-columns": `repeat(${columns()}, minmax(0, 1fr))` }}
			aria-label={t("show.all-slides")}
			onKeyDown={onKeyDown}
		>
			<For each={slides()}>
				{(slide, index) => (
					<button
						type="button"
						class="slide-grid__slide"
						classList={{ "slide-grid__slide--hidden": slide.hidden }}
						aria-label={slideName(slide, index() + 1)}
						aria-current={index() + 1 === shownPosition()}
						onClick={() => props.onChoose(index() + 1)}
					>
						<props.slideView slide={slide} scale={scale()} />
						<span class="slide-grid__number">{index() + 1}</span>
					</button>
				)}
			</For>
		</fieldset>
	);
}

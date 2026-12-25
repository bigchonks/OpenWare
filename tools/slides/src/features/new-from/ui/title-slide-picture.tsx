import { type Component, For, Show } from "solid-js";
import type { SlideDrawing } from "../../../model/presentation.ts";
import type { Variant } from "../../../model/theme-variant.ts";
import { sampleSlide, type ThemeName } from "../state.ts";
import "./title-slide-picture.css";

/** The size in points of the slides that a new presentation has. */
const SIZE = { width: 960, height: 540 };
/** How wide the picture is, in pixels. */
const WIDTH = 96;

const ACCENTS = ["accent1", "accent2", "accent3", "accent4", "accent5", "accent6"] as const;

/** Draws a slide of the size given, `scale` pixels per point. */
export type SlidePicture = Component<{ slide: SlideDrawing; scale: number; size: typeof SIZE }>;

/** A Title Slide in a variant of a theme, with the theme's accents along its foot. `slideView` draws the slide. */
export function TitleSlidePicture(props: {
	theme: ThemeName;
	variant: Variant;
	slideView: SlidePicture;
}) {
	return (
		<Show when={sampleSlide(props.theme, props.variant)}>
			{(slide) => (
				<span class="title-slide-picture">
					<props.slideView slide={slide()} scale={WIDTH / SIZE.width} size={SIZE} />
					<span class="title-slide-picture__accents">
						<For each={ACCENTS}>
							{(accent) => (
								<span
									class="title-slide-picture__accent"
									style={{ "background-color": slide().master.theme.colours[accent] }}
								/>
							)}
						</For>
					</span>
				</span>
			)}
		</Show>
	);
}

import { type Component, Show } from "solid-js";
import type { LooksOf } from "../../../model/object-looks.ts";
import type { DrawnSlide } from "../../../model/presentation.ts";
import { effectsPreview, passPreviewTime } from "../../../model/preview.ts";
import { FrameClock } from "../../../shared/ui/frame-clock.tsx";
import "./effects-preview.css";

/** Draws a slide with its objects as `looksOf` tells. */
type PlayedSlideView = Component<{ slide: DrawnSlide; scale: number; looksOf: LooksOf }>;

/** Plays the effects of the current slide over it in the slide editor. */
export function EffectsPreview(props: { scale: number; slideView: PlayedSlideView }) {
	return (
		<>
			<FrameClock isRunning={effectsPreview() !== null} onPass={passPreviewTime} />
			<Show when={effectsPreview()}>
				{(playing) => (
					<div class="effects-preview">
						<props.slideView
							slide={playing().slide}
							scale={props.scale}
							looksOf={playing().looksOf}
						/>
					</div>
				)}
			</Show>
		</>
	);
}

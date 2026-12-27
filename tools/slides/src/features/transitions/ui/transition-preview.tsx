import { onCleanup, Show } from "solid-js";
import { passPreviewTime, transitionPreview } from "../../../model/preview.ts";
import { FrameClock } from "../../../shared/ui/frame-clock.tsx";
import { slideBefore, stopSound } from "../state.ts";
import { type StagedSlideView, TransitionStage } from "./transition-stage.tsx";
import "./transition-preview.css";

/** Plays the transition of the current slide over it in the slide editor, from the slide before it in the show. */
export function TransitionPreview(props: { scale: number; slideView: StagedSlideView }) {
	const before = () => {
		const slide = transitionPreview()?.slide;
		const earlier = slide && slideBefore(slide);
		return earlier === undefined ? null : { slide: earlier };
	};
	return (
		<>
			<FrameClock isRunning={transitionPreview() !== null} onPass={passPreviewTime} />
			<Show when={transitionPreview()?.number} keyed>
				{(_number) => {
					const slide = transitionPreview()?.slide;
					onCleanup(stopSound);
					return (
						<Show when={slide}>
							{(after) => (
								<div class="transition-preview">
									<TransitionStage
										before={before()}
										after={{ slide: after() }}
										share={transitionPreview()?.share ?? 1}
										scale={props.scale}
										slideView={props.slideView}
									/>
								</div>
							)}
						</Show>
					);
				}}
			</Show>
		</>
	);
}

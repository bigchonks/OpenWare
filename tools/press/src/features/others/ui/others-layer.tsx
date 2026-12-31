import { createEffect, createMemo, Index, Show } from "solid-js";
import type { PageArea } from "../../../model/hit-test.ts";
import { areaPlace } from "../../../shared/area-place.ts";
import { turnedPlace } from "../../../shared/turned-place.ts";
import { othersOnPage } from "../state.ts";
import "./others-layer.css";

/** The text cursor of a person, with their name for a while each time it moves. */
function OtherCursor(props: { name: string; area: PageArea }) {
	let name: HTMLSpanElement | undefined;
	createEffect(() => {
		const { left, top } = props.area;
		for (const animation of name?.getAnimations() ?? []) animation.currentTime = 0;
		return [left, top];
	});
	return (
		<span class="other-cursor" style={{ ...areaPlace(props.area), width: "0" }}>
			<span ref={name} class="other-name">
				{props.name}
			</span>
		</span>
	);
}

/** Frames around what the other people have selected on a page, their selected text and their text cursors. */
export function OthersLayer(props: { page: number }) {
	const others = createMemo(() => othersOnPage(props.page));
	return (
		<div class="others-layer" aria-hidden="true">
			<Index each={others()}>
				{(other) => (
					<div style={{ "--person": other().colour }}>
						<Index each={other().text}>
							{(area) => <span class="other-text" style={areaPlace(area())} />}
						</Index>
						<Index each={other().objects}>
							{(area, index) => (
								<span class="other-frame" style={turnedPlace(area())}>
									<Show when={index === 0}>
										<span class="other-name">{other().name}</span>
									</Show>
								</span>
							)}
						</Index>
						<Show when={other().cursor}>
							{(area) => <OtherCursor name={other().name} area={area()} />}
						</Show>
					</div>
				)}
			</Index>
		</div>
	);
}

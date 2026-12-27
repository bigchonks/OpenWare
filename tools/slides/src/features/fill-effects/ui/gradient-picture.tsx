import { createUniqueId, Show } from "solid-js";
import type { Gradient } from "../../../model/fill.ts";
import { GradientPaint } from "../../../shared/ui/gradient-paint.tsx";
import "./gradient-picture.css";

/** A small rectangle filled with a gradient. */
export function GradientPicture(props: { gradient: Gradient | null }) {
	const id = createUniqueId();
	return (
		<svg class="gradient-picture" viewBox="0 0 40 30" preserveAspectRatio="none" aria-hidden="true">
			<Show when={props.gradient}>
				{(gradient) => <GradientPaint id={id} gradient={gradient()} />}
			</Show>
			<rect width="40" height="30" fill={`url(#${id})`} />
		</svg>
	);
}

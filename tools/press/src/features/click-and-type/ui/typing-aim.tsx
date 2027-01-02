import { TextAlignCenter, TextAlignEnd, TextAlignStart } from "lucide-solid";
import { createSignal, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { pointSize } from "../../../model/page-scale.ts";
import { PointedLayer } from "../../../shared/ui/pointed-layer.tsx";
import type { Aim } from "../logic/aim-across.ts";
import { aimAt } from "../state.ts";
import "./typing-aim.css";

const ICONS = { left: TextAlignStart, centre: TextAlignCenter, right: TextAlignEnd } as const;

/** Where the pointer is on the page, in CSS pixels from its corner, and how text started there is aligned. */
interface PointedAim {
	readonly x: number;
	readonly y: number;
	readonly aim: Aim;
}

/** Shows beside the pointer, over an empty place of a page, how the text that a double-click there starts is aligned. */
export function TypingAim(props: { page: number }) {
	const [pointed, setPointed] = createSignal<PointedAim | undefined>();
	const onPoint = (place: { readonly x: number; readonly y: number } | undefined) => {
		const point = place && { x: place.x / pointSize(), y: place.y / pointSize() };
		const aim = point && aimAt({ page: props.page, ...point });
		setPointed(place && aim && { ...place, aim });
	};
	return (
		<PointedLayer class="typing-aim" onPoint={onPoint}>
			<Show when={pointed()}>
				{(shown) => (
					<span
						class="typing-aim__icon"
						style={{ left: `${shown().x}px`, top: `${shown().y}px` }}
						data-aim={shown().aim}
						aria-hidden="true"
					>
						<Dynamic component={ICONS[shown().aim]} size={14} strokeWidth={1.5} />
					</span>
				)}
			</Show>
		</PointedLayer>
	);
}

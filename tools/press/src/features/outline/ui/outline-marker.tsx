import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Minus, Plus } from "lucide-solid";
import { createMemo, Show } from "solid-js";
import type { PlacedLine } from "../../../model/layout.ts";
import { MARKER_ROOM } from "../../../model/outlined-looks.ts";
import { points } from "../../../shared/points.ts";
import {
	dropSide,
	followMarker,
	headingName,
	type MarkedHeading,
	markerOf,
	selectHeading,
	toggleHeading,
} from "../state.ts";
import "./outline-marker.css";

/** The marker of a heading: a plus with text under it, and a minus without. A press on it reaches neither the text nor the focus. */
function HeadingMarker(props: { session: HeadlessSession; heading: MarkedHeading }) {
	const drag = followMarker(props.session);
	const onMouseDown = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	// The pointer's clicks are followed from the press on, as they may be drags.
	const onClick = (event: MouseEvent) => {
		if (event.detail === 0) selectHeading(props.session, props.heading.number);
	};
	return (
		<button
			type="button"
			class="outline-marker__button"
			classList={{
				"outline-marker__button--dragging": drag.gap() !== undefined,
				"outline-marker__button--before": dropSide(props.heading.number) === "before",
				"outline-marker__button--after": dropSide(props.heading.number) === "after",
			}}
			tabIndex={-1}
			data-outline-heading={props.heading.number}
			aria-label={headingName(props.heading)}
			aria-expanded={props.heading.hasUnder ? !props.heading.isCollapsed : undefined}
			onMouseDown={onMouseDown}
			onPointerDown={drag.press}
			onPointerMove={drag.move}
			onPointerUp={drag.release}
			onPointerCancel={drag.cancel}
			onClick={onClick}
			onDblClick={() => void toggleHeading(props.session, props.heading)}
		>
			<span class="outline-marker__sign" aria-hidden="true">
				<Show when={props.heading.hasUnder} fallback={<Minus size="100%" strokeWidth={2} />}>
					<Plus size="100%" strokeWidth={2} />
				</Show>
			</span>
		</button>
	);
}

/** What stands before each paragraph in Outline view, and after one of which only the first line shows. */
export function OutlineMarker(props: { session: HeadlessSession; placed: PlacedLine }) {
	const marker = createMemo(() => markerOf(props.placed));
	const line = () => props.placed.box.line;
	return (
		<Show when={marker()}>
			{(shown) => (
				<>
					<span
						class="outline-marker"
						style={{
							left: points(shown().left),
							width: points(MARKER_ROOM),
							height: points(line().height),
						}}
					>
						<Show
							when={shown().heading}
							fallback={<span class="outline-marker__dot" aria-hidden="true" />}
						>
							{(heading) => <HeadingMarker session={props.session} heading={heading()} />}
						</Show>
					</span>
					<Show when={shown().isCut}>
						<span
							class="outline-marker__more"
							aria-hidden="true"
							style={{
								left: points(line().left + line().width),
								height: points(line().height),
								"font-size": points(line().height),
							}}
						>
							…
						</span>
					</Show>
				</>
			)}
		</Show>
	);
}

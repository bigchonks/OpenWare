import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { ChevronDown, ChevronRight } from "lucide-solid";
import { createMemo, createSignal, For, Show } from "solid-js";
import { points } from "../../../shared/points.ts";
import { PointedLayer } from "../../../shared/ui/pointed-layer.tsx";
import {
	headingName,
	isTriangleShown,
	type PointerPlace,
	type Triangle,
	toggleHeading,
	trianglesOn,
} from "../state.ts";
import "./heading-triangles.css";

/** The triangle left of a heading. A press on it reaches neither the text nor the focus. */
function HeadingTriangle(props: { triangle: Triangle; onToggle: () => void }) {
	const heading = () => props.triangle.heading;
	const onMouseDown = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	return (
		<button
			type="button"
			class="heading-triangles__button"
			style={{
				left: points(props.triangle.left),
				top: points(props.triangle.top),
				height: points(props.triangle.height),
			}}
			tabIndex={-1}
			aria-label={headingName(heading())}
			aria-expanded={!heading().isCollapsed}
			onMouseDown={onMouseDown}
			onClick={() => props.onToggle()}
		>
			<Show
				when={heading().isCollapsed}
				fallback={<ChevronDown size="100%" strokeWidth={2} aria-hidden="true" />}
			>
				<ChevronRight size="100%" strokeWidth={2} aria-hidden="true" />
			</Show>
		</button>
	);
}

/** The triangles that expand and collapse the headings of a page: of the one that the pointer is on, and of those collapsed. */
export function HeadingTriangles(props: { session: HeadlessSession; page: number }) {
	const [pointed, setPointed] = createSignal<PointerPlace | undefined>();
	const triangles = createMemo(() => trianglesOn(props.page));
	const shown = () => triangles().filter((each) => isTriangleShown(each, pointed()));
	return (
		<PointedLayer class="heading-triangles" onPoint={(place) => setPointed(() => place)}>
			<For each={shown()}>
				{(triangle) => (
					<HeadingTriangle
						triangle={triangle}
						onToggle={() => void toggleHeading(props.session, triangle.heading)}
					/>
				)}
			</For>
		</PointedLayer>
	);
}

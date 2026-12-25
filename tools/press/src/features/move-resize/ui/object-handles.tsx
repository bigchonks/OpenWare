import { Anchor } from "lucide-solid";
import { createMemo, For, Index, type JSX, Show } from "solid-js";
import { points } from "../../../shared/points.ts";
import type { TurnedFrame } from "../logic/turned-point.ts";
import { HANDLES, handledOnPage, preview } from "../state.ts";
import "./object-handles.css";

/** The pointers over the handles from the top-left corner on, the same on opposite sides. */
const CURSORS = ["nwse-resize", "ns-resize", "nesw-resize", "ew-resize"] as const;

/** The angle between two neighbouring handles, in degrees. */
const HANDLE_ANGLE = 45;

function placeOf({ left, top, width, height, rotation }: TurnedFrame): JSX.CSSProperties {
	return {
		left: points(left),
		top: points(top),
		width: points(width),
		height: points(height),
		rotate: `${rotation}deg`,
	};
}

/** How far along a side of the frame a handle is: at its start, its middle or its end. */
function along(side: number): string {
	return `${(side + 1) * 50}%`;
}

/** The eight sizing handles of a selected object, and the edge of its frame that moves it. */
function Handles(props: { name: string; frame: TurnedFrame; isWhole: boolean }) {
	const cursorOf = (index: number) => {
		const turned = index + Math.round(props.frame.rotation / HANDLE_ANGLE);
		return CURSORS[turned % CURSORS.length];
	};
	return (
		<div class="object-handles__frame" style={placeOf(props.frame)}>
			<Show when={props.isWhole}>
				<svg class="object-handles__edge" aria-hidden="true">
					<rect data-object-edge="" width="100%" height="100%" />
				</svg>
			</Show>
			<For each={HANDLES}>
				{({ name, side }, index) => (
					<span
						class="object-handles__handle"
						data-handle={name}
						data-of={props.name}
						style={{ left: along(side.x), top: along(side.y), cursor: cursorOf(index()) }}
					/>
				)}
			</For>
		</div>
	);
}

/** Where letting go of the pointer would put what is dragged over a page, and the guides that it snaps to. */
function Preview(props: { page: number }) {
	const shown = () => {
		const drag = preview();
		return drag?.page === props.page ? drag : undefined;
	};
	return (
		<Show when={shown()}>
			{(drag) => (
				<>
					<Index each={drag().frames}>
						{(frame) => <span class="object-handles__preview" style={placeOf(frame())} />}
					</Index>
					<Show when={drag().across !== undefined}>
						<span
							class="object-handles__guide object-handles__guide--across"
							style={{ left: points(drag().across ?? 0) }}
						/>
					</Show>
					<Show when={drag().down !== undefined}>
						<span
							class="object-handles__guide object-handles__guide--down"
							style={{ top: points(drag().down ?? 0) }}
						/>
					</Show>
					<Show when={drag().caret}>
						{(caret) => (
							<span class="object-handles__caret" style={placeOf({ ...caret(), rotation: 0 })} />
						)}
					</Show>
				</>
			)}
		</Show>
	);
}

/** What moves and resizes the selected objects of a page with the pointer. The keys do the same, so none of it is told to screen readers. */
export function ObjectHandles(props: { page: number }) {
	const handled = createMemo(() => handledOnPage(props.page));
	return (
		<div class="object-handles" aria-hidden="true">
			<Index each={handled().anchors}>
				{(anchor) => (
					<span
						class="object-handles__anchor"
						style={{ left: points(anchor().left), top: points(anchor().top) }}
					>
						<Anchor size={16} strokeWidth={1.5} />
					</span>
				)}
			</Index>
			<Index each={handled().objects}>
				{(object) => (
					<Handles name={object().name} frame={object().frame} isWhole={object().isWhole} />
				)}
			</Index>
			<Preview page={props.page} />
		</div>
	);
}

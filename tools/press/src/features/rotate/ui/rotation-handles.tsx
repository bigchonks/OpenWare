import { RotateCw } from "lucide-solid";
import { createMemo, Index } from "solid-js";
import { turnedPlace } from "../../../shared/turned-place.ts";
import { turningOnPage } from "../state.ts";
import "./rotation-handles.css";

/** The round handles that turn the selected objects of a page with the pointer. Keys and the Arrange menu do the same, so they are not told to screen readers. */
export function RotationHandles(props: { page: number }) {
	const turning = createMemo(() => turningOnPage(props.page));
	return (
		<div class="rotation-handles" aria-hidden="true">
			<Index each={turning()}>
				{(object) => (
					<div class="rotation-handles__frame" style={turnedPlace(object().frame)}>
						<span
							class="rotation-handles__handle"
							classList={{ "rotation-handles__handle--inside": object().isInside }}
							data-rotates={object().name}
						>
							<RotateCw size={12} strokeWidth={2} />
						</span>
					</div>
				)}
			</Index>
		</div>
	);
}

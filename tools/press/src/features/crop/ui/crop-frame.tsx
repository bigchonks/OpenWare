import { createMemo, Show } from "solid-js";
import { shownImages } from "../../../model/drawing.ts";
import { turnedPlace } from "../../../shared/turned-place.ts";
import { FrameHandles } from "../../../shared/ui/frame-handles.tsx";
import { PictureImage } from "../../../shared/ui/picture-image.tsx";
import { wholePicturePlace } from "../../../shared/whole-picture-place.ts";
import { croppingOnPage } from "../state.ts";
import "./crop-frame.css";

type Cropping = NonNullable<ReturnType<typeof croppingOnPage>>;

/** The whole of a picture, dimmed, for the pointer to move inside the frame. */
function WholePicture(props: { cropping: Cropping }) {
	return (
		<div
			class="crop-frame__picture"
			data-crop-picture=""
			data-object={props.cropping.drawing.name}
			style={wholePicturePlace(props.cropping)}
		>
			<Show when={shownImages(props.cropping.drawing)[0]}>
				{(path) => <PictureImage picture={{ path: path(), look: props.cropping.drawing.look }} />}
			</Show>
		</div>
	);
}

/** The picture of a page that is in crop mode: the whole of it, dimmed, and the handles on its crop frame. The Format Picture pane does the same with the keyboard, so none of it is told to screen readers. */
export function CropFrame(props: { page: number }) {
	const cropping = createMemo(() => croppingOnPage(props.page));
	return (
		<Show when={cropping()}>
			{(shown) => (
				<div class="crop-frame" style={turnedPlace(shown().frame)} aria-hidden="true">
					<WholePicture cropping={shown()} />
					<FrameHandles
						class="crop-frame__handle"
						name={shown().drawing.name}
						rotation={shown().frame.rotation}
					/>
				</div>
			)}
		</Show>
	);
}

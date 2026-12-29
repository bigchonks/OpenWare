import { createEffect, createMemo, Show } from "solid-js";
import { turnedPlace } from "../../../shared/turned-place.ts";
import { PictureImage } from "../../../shared/ui/picture-image.tsx";
import { wholePicturePlace } from "../../../shared/whole-picture-place.ts";
import { drawnMark, markKind, removingOnPage } from "../state.ts";
import "./removal-frame.css";

type Shown = NonNullable<ReturnType<typeof removingOnPage>>;

/** The tint over what is taken as background. */
function Tint(props: { tint: Shown["tint"] }) {
	let canvas: HTMLCanvasElement | undefined;
	createEffect(() => {
		const { width, height, data } = props.tint;
		if (canvas === undefined) return;
		canvas.width = width;
		canvas.height = height;
		canvas.getContext("2d")?.putImageData(new ImageData(data, width, height), 0, 0);
	});
	return <canvas ref={canvas} />;
}

/** The mark that is being drawn on the picture. */
function DrawnMark(props: { width: number; height: number }) {
	return (
		<Show when={drawnMark()}>
			{(drawn) => (
				<svg
					class="removal-frame__mark"
					aria-hidden="true"
					classList={{ "removal-frame__mark--keep": drawn().mark === "keep" }}
					viewBox={`0 0 ${props.width} ${props.height}`}
					preserveAspectRatio="none"
				>
					<line
						x1={drawn().from.x}
						y1={drawn().from.y}
						x2={drawn().to.x}
						y2={drawn().to.y}
						vector-effect="non-scaling-stroke"
					/>
				</svg>
			)}
		</Show>
	);
}

/** The picture of a page whose background is being removed: the whole of it, what is taken as background tinted. The tint is for the eye alone, so none of it is told to screen readers. */
export function RemovalFrame(props: { page: number }) {
	const removing = createMemo(() => removingOnPage(props.page));
	return (
		<Show when={removing()}>
			{(shown) => (
				<div
					class="removal-frame"
					classList={{ "removal-frame--marking": markKind() !== null }}
					data-object={shown().drawing.name}
					style={turnedPlace(shown().frame)}
					aria-hidden="true"
				>
					<div class="removal-frame__picture" style={wholePicturePlace(shown())}>
						<PictureImage picture={{ path: shown().original, look: shown().drawing.look }} />
						<Tint tint={shown().tint} />
					</div>
					<DrawnMark width={shown().frame.width} height={shown().frame.height} />
				</div>
			)}
		</Show>
	);
}

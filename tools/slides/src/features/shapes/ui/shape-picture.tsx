import { TextCursorInput } from "lucide-solid";
import { For, Show } from "solid-js";
import { pathData } from "../../../model/outline-path.ts";
import { presetOutline } from "../../../model/preset-outline.ts";
import { galleryShape, type PathKind, type ShapeId } from "../../../model/shape-gallery.ts";
import { pictureBox } from "../logic/picture-box.ts";
import "./shape-picture.css";

/** The size of a gallery's picture, in pixels, and the room around the shape in it. */
const SIZE = { width: 22, height: 18 };
const ROOM = 3;

/** The arrows at the ends of a line across the picture, and of a connector, whose ends are level. */
const SLANTED_ARROWS = { start: "M4.5 1L0 0L1.5 4.5", end: "M17.5 17L22 18L20.5 13.5" };
const LEVEL_ARROWS = { start: "M3 -2L0 0L3 2", end: "M19 16L22 18L19 20" };

/** What the shapes drawn from points look like, across the picture. */
const PATHS: Readonly<Record<PathKind, string>> = {
	corners: "M2 5L13 0L22 9L16 18L4 16Z",
	curve: "M0 14C4 -4 10 -2 11 9C12 20 18 22 22 4",
	scribble: "M0 12C2 0 7 0 6 9C5 18 11 15 11 7C11 -1 17 2 15 10C13 18 19 17 22 11",
};

/** The outline of a shape of the gallery, small, beside its name. */
export function ShapePicture(props: { id: ShapeId }) {
	const shape = () => galleryShape(props.id);
	const paths = () => {
		if (shape().path !== undefined) return [];
		return presetOutline({ preset: shape().preset, adjustments: {}, ...SIZE })
			.filter((part) => part.isStroked)
			.map((part) => part.path);
	};
	const points = () => paths().flatMap((path) => path.flatMap((step) => step.points));
	const arrows = () => (shape().preset === "straightConnector1" ? SLANTED_ARROWS : LEVEL_ARROWS);
	return (
		<Show
			when={!shape().isTextBox}
			fallback={<TextCursorInput class="shape-picture" strokeWidth={1.5} aria-hidden="true" />}
		>
			<svg class="shape-picture" viewBox={pictureBox(points(), SIZE, ROOM)} aria-hidden="true">
				<For each={paths()}>{(path) => <path d={pathData(path)} />}</For>
				<Show when={shape().path}>{(path) => <path d={PATHS[path()]} />}</Show>
				<Show when={(shape().arrows ?? "none") !== "none"}>
					<path d={arrows().end} />
				</Show>
				<Show when={shape().arrows === "both"}>
					<path d={arrows().start} />
				</Show>
			</svg>
		</Show>
	);
}

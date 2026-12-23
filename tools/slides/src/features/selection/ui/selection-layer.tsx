import { currentSlide } from "../../../model/document.ts";
import { selectedObjects } from "../../../model/object-selection.ts";
import type { Session } from "../state.ts";
import { EditorKeys } from "./editor-keys.tsx";
import { Marquee } from "./marquee.tsx";
import { ObjectClicks } from "./object-clicks.tsx";
import { ObjectFrames } from "./object-frames.tsx";
import { TextEditing } from "./text-editing.tsx";
import "./selection-layer.css";

/**
 * What the slide editor shows over the slide, `scale` pixels per point: the frames of the selected
 * objects. In `region`, the slide editor, it makes clicks, drags and keys select objects and text.
 */
export function SelectionLayer(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	const selected = () => new Set(selectedObjects().map((object) => object.name));
	return (
		<div class="selection-layer" aria-hidden="true">
			<ObjectFrames
				objects={currentSlide()?.objects ?? []}
				selected={selected()}
				scale={props.scale}
			/>
			<ObjectClicks session={props.session} region={props.region} />
			<Marquee session={props.session} region={props.region} scale={props.scale} />
			<EditorKeys session={props.session} region={props.region} />
			<TextEditing session={props.session} region={props.region} />
		</div>
	);
}

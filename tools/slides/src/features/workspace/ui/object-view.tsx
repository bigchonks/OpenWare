import { For, type JSX, Show } from "solid-js";
import type { DrawnObject } from "../../../model/objects.ts";
import { plainText } from "../../../model/text.ts";
import { t } from "../../../text.ts";
import { promptKey } from "../logic/prompt-key.ts";
import { ObjectShape } from "./object-shape.tsx";
import { ObjectText } from "./object-text.tsx";
import "./object-view.css";

/** The kinds of object that Slides shows only the place of. */
const PLACES: ReadonlySet<string> = new Set([
	"table",
	"chart",
	"smartart",
	"audio",
	"video",
	"ink",
	"other",
]);

function isEmptyPlaceholder({ placeholder, text }: DrawnObject): boolean {
	return placeholder !== null && text !== null && plainText(text) === "";
}

/** What an object shows inside its frame, other than the objects of a group. */
function ObjectContent(props: { object: DrawnObject; prompt: string | undefined }) {
	return (
		<Show
			when={!PLACES.has(props.object.kind)}
			fallback={<p class="object-view__place">{props.object.name}</p>}
		>
			<ObjectShape object={props.object} />
			<Show when={props.object.text}>
				{(text) => <ObjectText text={text()} prompt={props.prompt} />}
			</Show>
		</Show>
	);
}

/**
 * An object of a slide in its place, at one pixel per point from `origin`, the corner of the group
 * holding it. With `prompts`, as in the slide editor, an empty placeholder shows its prompt.
 */
export function ObjectView(props: {
	object: DrawnObject;
	prompts: boolean;
	origin?: { left: number; top: number };
}) {
	const prompt = () => {
		const { placeholder } = props.object;
		const shows = props.prompts && placeholder !== null && isEmptyPlaceholder(props.object);
		return shows ? t(promptKey(placeholder)) : undefined;
	};
	const place = (): JSX.CSSProperties => ({
		left: `${props.object.left - (props.origin?.left ?? 0)}px`,
		top: `${props.object.top - (props.origin?.top ?? 0)}px`,
		width: `${props.object.width}px`,
		height: `${props.object.height}px`,
		transform: `rotate(${props.object.rotation}deg)`,
	});
	return (
		<Show when={!props.object.hidden}>
			<fieldset
				class="object-view"
				classList={{ "object-view--empty": prompt() !== undefined }}
				aria-label={props.object.name}
				style={place()}
			>
				<Show
					when={props.object.kind === "group"}
					fallback={<ObjectContent object={props.object} prompt={prompt()} />}
				>
					<For each={props.object.children}>
						{(child) => <ObjectView object={child} prompts={props.prompts} origin={props.object} />}
					</For>
				</Show>
			</fieldset>
		</Show>
	);
}

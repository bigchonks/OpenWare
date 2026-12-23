import { Index, Show } from "solid-js";
import { editedObject } from "../../../model/object-selection.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { plainText } from "../../../model/text.ts";
import { objectPlace } from "../../../shared/object-place.ts";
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
function ObjectContent(props: {
	object: DrawnObject;
	prompt: string | undefined;
	isEdited: boolean;
}) {
	return (
		<Show
			when={!PLACES.has(props.object.kind)}
			fallback={<p class="object-view__place">{props.object.name}</p>}
		>
			<ObjectShape object={props.object} />
			<Show when={props.object.text}>
				{(text) => (
					<ObjectText
						text={text()}
						prompt={props.prompt}
						editedName={props.isEdited ? props.object.name : undefined}
					/>
				)}
			</Show>
		</Show>
	);
}

/**
 * An object of a slide in its place, at one pixel per point from `origin`, the corner of the group
 * holding it. With `editing`, as in the slide editor, it can be selected and its text edited, and
 * an empty placeholder shows its prompt until then.
 */
export function ObjectView(props: {
	object: DrawnObject;
	editing: boolean;
	origin?: { left: number; top: number };
}) {
	const isEdited = () => props.editing && editedObject()?.name === props.object.name;
	const isEmpty = () => props.editing && isEmptyPlaceholder(props.object);
	const prompt = () => {
		const { placeholder } = props.object;
		const shows = placeholder !== null && isEmpty() && !isEdited();
		return shows ? t(promptKey(placeholder)) : undefined;
	};
	return (
		<Show when={!props.object.hidden}>
			<fieldset
				class="object-view"
				classList={{ "object-view--empty": isEmpty() }}
				aria-label={props.object.name}
				data-object={props.editing ? props.object.name : undefined}
				style={objectPlace(props.object, props.origin)}
			>
				<Show
					when={props.object.kind === "group"}
					fallback={<ObjectContent object={props.object} prompt={prompt()} isEdited={isEdited()} />}
				>
					<Index each={props.object.children}>
						{(child) => (
							<ObjectView object={child()} editing={props.editing} origin={props.object} />
						)}
					</Index>
				</Show>
			</fieldset>
		</Show>
	);
}

import { Index, type JSX, Show } from "solid-js";
import type { DrawnFill } from "../../../model/fill.ts";
import { linkOf } from "../../../model/object-link.ts";
import { editedObject } from "../../../model/object-selection.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { promptOf } from "../../../model/prompt.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { linkMark } from "../logic/link-mark.ts";
import { BackgroundFill } from "./background-fill.tsx";
import { ObjectShape } from "./object-shape.tsx";
import { ObjectText } from "./object-text.tsx";
import { TableView } from "./table-view.tsx";
import "./object-view.css";

/** The kinds of object that Slides shows only the place of. */
const PLACES: ReadonlySet<string> = new Set([
	"chart",
	"smartart",
	"audio",
	"video",
	"ink",
	"other",
]);

/** How opaque an object is drawn, and each paragraph of its text, from 0 to 1. */
interface Opacities {
	readonly object: number;
	readonly paragraphs: readonly number[];
}

/** The CSS that draws an object as opaque as given. One not drawn at all takes no clicks, and is not read out. */
function opacityStyle(opacity: number | undefined): JSX.CSSProperties {
	if (opacity === undefined || opacity === 1) return {};
	return { opacity, ...(opacity === 0 ? { visibility: "hidden" } : {}) };
}

/** What an object shows inside its frame, other than the objects of a group. */
function ObjectContent(props: {
	object: DrawnObject;
	background: DrawnFill;
	groups: readonly DrawnObject[];
	prompt: string | undefined;
	editing: boolean;
	isEdited: boolean;
	/** How opaque each paragraph of its text is drawn; left out, all are fully shown. */
	paragraphOpacities: readonly number[] | undefined;
}) {
	return (
		<Show
			when={!PLACES.has(props.object.kind)}
			fallback={<p class="object-view__place">{props.object.name}</p>}
		>
			<Show when={props.object.fill.kind === "background"}>
				<BackgroundFill object={props.object} background={props.background} groups={props.groups} />
			</Show>
			<ObjectShape object={props.object} />
			<Show when={props.object.table}>
				{(table) => <TableView name={props.object.name} table={table()} editing={props.editing} />}
			</Show>
			<Show when={props.object.text}>
				{(text) => (
					<ObjectText
						text={text()}
						prompt={props.prompt}
						label={props.isEdited ? props.object.name : undefined}
						isEdited={props.isEdited}
						isUpsideDown={props.object.flipV}
						opacities={props.paragraphOpacities}
					/>
				)}
			</Show>
		</Show>
	);
}

/**
 * An object of a slide in its place, at one pixel per point. `background` is the slide's, and `groups`
 * are the groups holding the object, from the innermost out. With `editing`, as in the slide editor, it can be selected and its text edited, and
 * an empty placeholder shows its prompt until then.
 */
export function ObjectView(props: {
	object: DrawnObject;
	background: DrawnFill;
	editing: boolean;
	groups?: readonly DrawnObject[];
	/** Draws what an empty placeholder offers to fill it with, in the slide editor. */
	offers?: ((object: DrawnObject) => JSX.Element) | undefined;
	/** Tells how opaque the show draws an object now. */
	opacitiesOf?: ((object: DrawnObject) => Opacities) | undefined;
}) {
	const opacities = () => props.opacitiesOf?.(props.object);
	const groups = () => props.groups ?? [];
	const isEdited = () => props.editing && editedObject()?.name === props.object.name;
	const ownPrompt = () => (props.editing ? promptOf(props.object) : null);
	const prompt = () => (isEdited() ? undefined : (ownPrompt() ?? undefined));
	return (
		<Show when={!props.object.hidden}>
			<fieldset
				class="object-view"
				classList={{
					"object-view--empty": ownPrompt() !== null,
					"object-view--line": props.object.kind === "connector",
				}}
				aria-label={props.object.name}
				data-object={props.editing ? props.object.name : undefined}
				{...linkMark(linkOf(props.object), () => "")}
				style={{
					...objectPlace(props.object, groups()[0]),
					...opacityStyle(opacities()?.object),
				}}
			>
				<Show
					when={props.object.kind === "group"}
					fallback={
						<ObjectContent
							object={props.object}
							background={props.background}
							groups={groups()}
							prompt={prompt()}
							editing={props.editing}
							isEdited={isEdited()}
							paragraphOpacities={opacities()?.paragraphs}
						/>
					}
				>
					<Index each={props.object.children}>
						{(child) => (
							<ObjectView
								object={child()}
								background={props.background}
								editing={props.editing}
								groups={[props.object, ...groups()]}
								offers={props.offers}
								opacitiesOf={props.opacitiesOf}
							/>
						)}
					</Index>
				</Show>
				<Show when={ownPrompt() !== null}>{props.offers?.(props.object)}</Show>
			</fieldset>
		</Show>
	);
}

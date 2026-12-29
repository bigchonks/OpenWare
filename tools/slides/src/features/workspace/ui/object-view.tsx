import { createMemo, createUniqueId, Index, type JSX, Show } from "solid-js";
import { depthView } from "../../../model/depth.ts";
import { objectSelection } from "../../../model/document.ts";
import type { DrawnFill } from "../../../model/fill.ts";
import { linkOf } from "../../../model/object-link.ts";
import type { LooksOf, ObjectLooks } from "../../../model/object-looks.ts";
import { croppedPicture, editedObject } from "../../../model/object-selection.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { promptOf } from "../../../model/prompt.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { EffectFilter } from "../../../shared/ui/effect-filter.tsx";
import { linkMark } from "../logic/link-mark.ts";
import { lookStyle } from "../logic/look-style.ts";
import { viewTransform } from "../logic/view-transform.ts";
import { BackgroundFill } from "./background-fill.tsx";
import { ObjectCopy } from "./object-copy.tsx";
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

/** What an object shows inside its frame, other than the objects of a group. */
function ObjectContent(props: {
	object: DrawnObject;
	background: DrawnFill;
	groups: readonly DrawnObject[];
	prompt: string | undefined;
	editing: boolean;
	isEdited: boolean;
	/** How effects draw its shape and the paragraphs of its text; left out, they are as they are. */
	looks: ObjectLooks | undefined;
}) {
	return (
		<Show
			when={!PLACES.has(props.object.kind)}
			fallback={<p class="object-view__place">{props.object.name}</p>}
		>
			<div class="object-view__shape" style={lookStyle(props.looks?.shape, { size: props.object })}>
				<Show when={props.object.fill.kind === "background"}>
					<BackgroundFill
						object={props.object}
						background={props.background}
						groups={props.groups}
					/>
				</Show>
				<ObjectShape object={props.object} />
			</div>
			<Show when={props.object.table}>
				{(table) => <TableView name={props.object.name} table={table()} editing={props.editing} />}
			</Show>
			<Show when={props.object.text}>
				{(text) => (
					<ObjectText
						text={text()}
						room={props.object}
						prompt={props.prompt}
						label={props.isEdited ? props.object.name : undefined}
						isEdited={props.isEdited}
						isUpsideDown={props.object.flipV}
						looks={props.looks?.paragraphs}
					/>
				)}
			</Show>
		</Show>
	);
}

interface ViewProps {
	object: DrawnObject;
	background: DrawnFill;
	editing: boolean;
	groups?: readonly DrawnObject[];
	/** Draws what an empty placeholder offers to fill it with, in the slide editor. */
	offers?: ((object: DrawnObject) => JSX.Element) | undefined;
	/** Tells how effects draw an object now. */
	looksOf?: LooksOf | undefined;
}

/** What an object shows in its frame: its own content, or the objects of a group. */
function ObjectBody(props: ViewProps & { groups: readonly DrawnObject[] }) {
	const isEdited = () => props.editing && editedObject()?.name === props.object.name;
	const prompt = () =>
		props.editing && !isEdited() ? (promptOf(props.object) ?? undefined) : undefined;
	return (
		<Show
			when={props.object.kind === "group"}
			fallback={
				<ObjectContent
					object={props.object}
					background={props.background}
					groups={props.groups}
					prompt={prompt()}
					editing={props.editing}
					isEdited={isEdited()}
					looks={props.looksOf?.(props.object)}
				/>
			}
		>
			<Index each={props.object.children}>
				{(child) => (
					<ObjectView
						object={child()}
						background={props.background}
						editing={props.editing}
						groups={[props.object, ...props.groups]}
						offers={props.offers}
						looksOf={props.looksOf}
					/>
				)}
			</Index>
		</Show>
	);
}

/** Whether an object has effects that change how it is drawn itself, not only what it casts. */
function isFiltered({ effects }: DrawnObject): boolean {
	const { shadow, glow, softEdge } = effects;
	return (shadow?.isInner ?? false) || glow !== null || softEdge > 0;
}

/**
 * An object of a slide in its place, at one pixel per point, over the shadow and the reflection it
 * casts. `background` is the slide's, and `groups` are the groups holding the object, from the
 * innermost out. With `editing`, as in the slide editor, it can be selected and its text edited, and
 * an empty placeholder shows its prompt until then.
 */
export function ObjectView(props: ViewProps) {
	const filter = createUniqueId();
	const groups = () => props.groups ?? [];
	const isEmpty = () => props.editing && promptOf(props.object) !== null;
	const turn = () => [props.object, ...groups()].reduce((sum, { rotation }) => sum + rotation, 0);
	/** In crop mode the slide editor draws the picture over the slide, with what the crop cuts off. */
	const isCropped = () => props.editing && props.object === croppedPicture();
	const isSelected = () => props.editing && objectSelection().names.has(props.object.name);
	const isLit = () => isFiltered(props.object) || props.object.bevel !== null;
	const view = createMemo(() => depthView(props.object.source));
	const flatPlace = () => objectPlace(props.object, groups()[0]);
	const turnedPlace = () => {
		const [flat, seen] = [flatPlace(), view()];
		if (seen === null) return flat;
		return { ...flat, transform: `${flat.transform} ${viewTransform(seen, props.object)}` };
	};
	const place = (): JSX.CSSProperties => {
		const { transform, ...frame } = turnedPlace();
		const look = props.looksOf?.(props.object).object;
		return {
			...frame,
			...lookStyle(look, { size: props.object, transform }),
			...(isCropped() ? { opacity: 0 } : {}),
		};
	};
	return (
		<Show when={!props.object.hidden}>
			<ObjectCopy
				object={props.object}
				turn={turn()}
				place={place()}
				content={() => (
					<ObjectBody
						object={props.object}
						background={props.background}
						editing={false}
						groups={groups()}
						looksOf={props.looksOf}
					/>
				)}
			/>
			<fieldset
				class="object-view"
				classList={{
					"object-view--empty": isEmpty(),
					"object-view--selected": isSelected(),
					"object-view--line": props.object.kind === "connector",
				}}
				aria-label={props.object.name}
				data-object={props.editing ? props.object.name : undefined}
				{...linkMark(linkOf(props.object), () => "")}
				style={{
					...place(),
					filter: isLit() ? `url(#${filter})` : undefined,
				}}
			>
				<Show when={isLit()}>
					<svg class="object-view__filter" aria-hidden="true">
						<EffectFilter
							id={filter}
							effects={props.object.effects}
							bevel={props.object.bevel}
							turn={turn()}
							width={props.object.width}
							height={props.object.height}
						/>
					</svg>
				</Show>
				<ObjectBody {...props} groups={groups()} />
				<Show when={isEmpty()}>{props.offers?.(props.object)}</Show>
			</fieldset>
		</Show>
	);
}

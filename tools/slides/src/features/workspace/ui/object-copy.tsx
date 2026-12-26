import { createUniqueId, type JSX, Show } from "solid-js";
import { reflectionFade, reflectionMatrix, shadowMatrix } from "../../../model/effect-copies.ts";
import type { Matrix } from "../../../model/matrix.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import type { Reflection, Shadow } from "../../../model/visual-effects.ts";
import { ShadowFilter } from "../../../shared/ui/shadow-filter.tsx";
import { fadeMask } from "../logic/fade-mask.ts";
import "./object-copy.css";

/** The room around a reflected object for what stands out of its frame, such as its outline, in points. */
const ROOM = 40;

function matrixStyle(matrix: Matrix): JSX.CSSProperties {
	return { transform: `matrix(${matrix.join(", ")})` };
}

interface CopyProps {
	object: DrawnObject;
	/** How far the object is turned on the slide, with the groups holding it. */
	turn: number;
	/** The object drawn again, without what only the original has. */
	children: JSX.Element;
}

/** The shadow behind an object: its shape in the shadow's colour. */
function CastShadow(props: CopyProps & { shadow: Shadow }) {
	const id = createUniqueId();
	return (
		<div class="object-copy__cast" style={{ filter: `url(#${id})` }}>
			<svg class="object-copy__filter" aria-hidden="true">
				<ShadowFilter
					id={id}
					shadow={props.shadow}
					width={props.object.width}
					height={props.object.height}
				/>
			</svg>
			<div
				class="object-copy__content"
				style={matrixStyle(shadowMatrix(props.object, props.shadow, props.turn))}
			>
				{props.children}
			</div>
		</div>
	);
}

/** The reflection below an object, fading out. */
function CastReflection(props: CopyProps & { reflection: Reflection }) {
	const mask = () => {
		const { object, reflection, turn } = props;
		const box = { width: object.width + 2 * ROOM, height: object.height + 2 * ROOM };
		return fadeMask(box, { ...reflection, ...reflectionFade(object, reflection, turn) });
	};
	const mirror = () => matrixStyle(reflectionMatrix(props.object, props.reflection, props.turn));
	return (
		<div class="object-copy__cast" style={{ filter: `blur(${props.reflection.blur / 2}px)` }}>
			<div class="object-copy__content" style={mirror()}>
				<div
					class="object-copy__faded"
					style={{ "--room": `${ROOM}px`, "mask-image": mask(), "-webkit-mask-image": mask() }}
				>
					<div class="object-copy__content">{props.children}</div>
				</div>
			</div>
		</div>
	);
}

/** What an object casts behind and below itself, its shadow and its reflection, where `place` puts the object. */
export function ObjectCopy(props: {
	object: DrawnObject;
	turn: number;
	place: JSX.CSSProperties;
	/** Draws the object again. */
	content: () => JSX.Element;
}) {
	const shadow = () => {
		const { shadow: cast } = props.object.effects;
		return cast?.isInner ? null : cast;
	};
	const reflection = () => props.object.effects.reflection;
	return (
		<>
			<Show when={shadow()}>
				{(cast) => (
					<div class="object-copy" aria-hidden="true" style={props.place}>
						<CastShadow object={props.object} turn={props.turn} shadow={cast()}>
							{props.content()}
						</CastShadow>
					</div>
				)}
			</Show>
			<Show when={reflection()}>
				{(cast) => (
					<div class="object-copy" aria-hidden="true" style={props.place}>
						<CastReflection object={props.object} turn={props.turn} reflection={cast()}>
							{props.content()}
						</CastReflection>
					</div>
				)}
			</Show>
		</>
	);
}

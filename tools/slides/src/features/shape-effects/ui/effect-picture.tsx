import { createUniqueId, Show } from "solid-js";
import { themeColour } from "../../../model/colour.ts";
import { currentSlide } from "../../../model/document.ts";
import { reflectionMatrix, shadowMatrix } from "../../../model/effect-copies.ts";
import type { Matrix } from "../../../model/matrix.ts";
import type { DrawnEffects, Reflection, Shadow } from "../../../model/visual-effects.ts";
import type { XmlElement } from "../../../model/xml.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { EffectFilter } from "../../../shared/ui/effect-filter.tsx";
import { ShadowFilter } from "../../../shared/ui/shadow-filter.tsx";
import { effectLook } from "../state.ts";
import "./effect-picture.css";

/** The shape that has the effect, in points. */
const SHAPE = { width: 40, height: 24 };
/** What the picture shows, with room around the shape for the largest effect. */
const VIEW = "-20 -18 80 74";

function transformOf(matrix: Matrix): string {
	return `matrix(${matrix.join(" ")})`;
}

/** The shadow behind the shape. */
function PictureShadow(props: { shadow: Shadow }) {
	const id = createUniqueId();
	return (
		<g style={{ filter: `url(#${id})` }}>
			<ShadowFilter id={id} shadow={props.shadow} {...SHAPE} />
			<rect {...SHAPE} rx="3" transform={transformOf(shadowMatrix(SHAPE, props.shadow, 0))} />
		</g>
	);
}

/** The reflection below the shape, fading out. */
function PictureReflection(props: { reflection: Reflection; colour: string }) {
	const id = createUniqueId();
	const stop = (offset: number, opacity: number) => (
		<stop offset={offset} style={{ "stop-color": props.colour, "stop-opacity": opacity }} />
	);
	return (
		<>
			<linearGradient id={id} x1="0" y1="1" x2="0" y2="0">
				{stop(0, props.reflection.startOpacity)}
				{stop(props.reflection.share, props.reflection.endOpacity)}
				{stop(props.reflection.share, 0)}
			</linearGradient>
			<rect
				{...SHAPE}
				rx="3"
				transform={transformOf(reflectionMatrix(SHAPE, props.reflection, 0))}
				style={{ fill: `url(#${id})` }}
			/>
		</>
	);
}

function PictureShape(props: { effects: DrawnEffects; colour: string }) {
	const id = createUniqueId();
	const outer = () => (props.effects.shadow?.isInner ? null : props.effects.shadow);
	return (
		<svg class="effect-picture" viewBox={VIEW} aria-hidden="true">
			<EffectFilter id={id} effects={props.effects} turn={0} {...SHAPE} />
			<Show when={outer()}>{(shadow) => <PictureShadow shadow={shadow()} />}</Show>
			<Show when={props.effects.reflection}>
				{(reflection) => <PictureReflection reflection={reflection()} colour={props.colour} />}
			</Show>
			<rect {...SHAPE} rx="3" style={{ fill: props.colour, filter: `url(#${id})` }} />
		</svg>
	);
}

/** A small shape with an effect of a gallery, in the colours of the current slide. */
export function EffectPicture(props: { effect: XmlElement }) {
	return (
		<Show when={currentSlide()?.colours}>
			{(colours) => (
				<PictureShape
					effects={effectLook(props.effect, colours())}
					colour={cssColour(themeColour("accent1", colours()))}
				/>
			)}
		</Show>
	);
}

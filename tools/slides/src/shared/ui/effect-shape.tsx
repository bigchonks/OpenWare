import { createUniqueId, Show } from "solid-js";
import type { Bevel } from "../../model/bevel.ts";
import { reflectionMatrix, shadowMatrix } from "../../model/effect-copies.ts";
import type { Matrix } from "../../model/matrix.ts";
import type { DrawnEffects, Reflection, Shadow } from "../../model/visual-effects.ts";
import { EffectFilter } from "./effect-filter.tsx";
import { ShadowFilter } from "./shadow-filter.tsx";
import "./effect-shape.css";

/** The shape that has the effects, in points. */
const SHAPE = { width: 40, height: 24 };
/** What the picture shows, with room around the shape for the largest effect. */
const PAGE = { x: -20, y: -18, width: 80, height: 74 };
const VIEW = Object.values(PAGE).join(" ");

function transformOf(matrix: Matrix): string {
	return `matrix(${matrix.join(" ")})`;
}

/** The shadow behind the shape. */
function ShapeShadow(props: { shadow: Shadow }) {
	const id = createUniqueId();
	return (
		<g style={{ filter: `url(#${id})` }}>
			<ShadowFilter id={id} shadow={props.shadow} {...SHAPE} />
			<rect {...SHAPE} rx="3" transform={transformOf(shadowMatrix(SHAPE, props.shadow, 0))} />
		</g>
	);
}

/** The reflection below the shape, fading out. */
function ShapeReflection(props: { reflection: Reflection; colour: string }) {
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

/** The slide that a sample shape lies on. Its colours are #RRGGBB. */
interface SamplePage {
	readonly background: string;
	/** The outline that it gives the shape, whose width is in points. */
	readonly line: string;
	readonly lineWidth: number;
}

/** A small sample shape, filled in `colour`, that shows effects, and with them a bevel. It lies on nothing unless `page` is given. */
export function EffectShape(props: {
	effects: DrawnEffects;
	colour: string;
	bevel?: Bevel | null;
	page?: SamplePage;
}) {
	const id = createUniqueId();
	const outer = () => (props.effects.shadow?.isInner ? null : props.effects.shadow);
	return (
		<svg class="effect-shape" viewBox={VIEW} aria-hidden="true">
			<EffectFilter
				id={id}
				effects={props.effects}
				bevel={props.bevel ?? null}
				turn={0}
				{...SHAPE}
			/>
			<Show when={props.page}>
				{(page) => <rect {...PAGE} style={{ fill: page().background }} />}
			</Show>
			<Show when={outer()}>{(shadow) => <ShapeShadow shadow={shadow()} />}</Show>
			<Show when={props.effects.reflection}>
				{(reflection) => <ShapeReflection reflection={reflection()} colour={props.colour} />}
			</Show>
			<rect
				{...SHAPE}
				rx="3"
				style={{
					fill: props.colour,
					filter: `url(#${id})`,
					stroke: props.page?.line ?? "none",
					"stroke-width": `${props.page?.lineWidth ?? 0}px`,
				}}
			/>
		</svg>
	);
}

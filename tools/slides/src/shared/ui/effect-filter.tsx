import { Show } from "solid-js";
import { shadowOffset } from "../../model/effect-copies.ts";
import type { DrawnEffects, Glow, Shadow } from "../../model/visual-effects.ts";
import { cssColour } from "../css-colour.ts";
import { FilterFrame } from "./filter-frame.tsx";

/** Fades out a band along the edges of what is drawn. */
function SoftEdge(props: { width: number }) {
	return (
		<>
			<feGaussianBlur in="SourceAlpha" stdDeviation={props.width / 2} />
			{/* Half of a blurred edge lies inside, which then runs from nothing to all there is. */}
			<feComponentTransfer result="band">
				<feFuncA type="linear" slope="2" intercept="-1" />
			</feComponentTransfer>
			<feComposite in="SourceGraphic" in2="band" operator="in" />
		</>
	);
}

/** Lays a shadow over what is drawn so far, inside its edges. */
function InnerShadow(props: { shadow: Shadow; turn: number }) {
	const offset = () => shadowOffset(props.shadow, props.turn);
	return (
		<>
			<feOffset in="object" dx={offset()[0]} dy={offset()[1]} />
			<feGaussianBlur stdDeviation={props.shadow.blur / 2} result="light" />
			<feFlood style={{ "flood-color": cssColour(props.shadow.colour) }} />
			<feComposite in2="light" operator="out" />
			<feComposite in2="object" operator="in" result="shade" />
			<feMerge>
				<feMergeNode in="object" />
				<feMergeNode in="shade" />
			</feMerge>
		</>
	);
}

/** Lays a glow behind what is drawn so far. */
function GlowAround(props: { glow: Glow }) {
	return (
		<>
			<feGaussianBlur in="object" stdDeviation={props.glow.radius / 2} />
			{/* Half of a blurred edge lies outside, which then starts with all of the glow. */}
			<feComponentTransfer result="halo">
				<feFuncA type="linear" slope="2" />
			</feComponentTransfer>
			<feFlood style={{ "flood-color": cssColour(props.glow.colour) }} />
			<feComposite in2="halo" operator="in" result="glow" />
			<feMerge>
				<feMergeNode in="glow" />
				<feMergeNode in="lit" />
			</feMerge>
		</>
	);
}

/**
 * A filter, which styles name by `id`, that gives what is drawn in a frame its soft edges, inner
 * shadow and glow. `turn` is how far the frame is turned on the slide, in degrees.
 */
export function EffectFilter(props: {
	id: string;
	effects: DrawnEffects;
	turn: number;
	width: number;
	height: number;
}) {
	const innerShadow = () => (props.effects.shadow?.isInner ? props.effects.shadow : null);
	// What stands out of the frame, such as a thick outline or long text, is kept too.
	const reach = () => 2 * (props.effects.glow?.radius ?? 0) + props.width + props.height;
	return (
		<FilterFrame id={props.id} width={props.width} height={props.height} reach={reach()}>
			<Show
				when={props.effects.softEdge > 0}
				fallback={<feOffset in="SourceGraphic" dx="0" dy="0" />}
			>
				<SoftEdge width={props.effects.softEdge} />
			</Show>
			<feOffset dx="0" dy="0" result="object" />
			<Show when={innerShadow()}>
				{(shadow) => <InnerShadow shadow={shadow()} turn={props.turn} />}
			</Show>
			<feOffset dx="0" dy="0" result="lit" />
			<Show when={props.effects.glow}>{(glow) => <GlowAround glow={glow()} />}</Show>
		</FilterFrame>
	);
}

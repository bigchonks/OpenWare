import { Show } from "solid-js";
import type { Bevel } from "../../model/bevel.ts";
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

/** How high the light that falls on a bevel stands, in degrees, and how much of it a flat surface has to give back to keep its colours. */
const LIGHT = { elevation: 55, constant: 1 / Math.sin((55 * Math.PI) / 180) };

/** What turns the blurred edge of an outline into a bevel's profile: only the half of the blur that lies inside shows. */
function profileTable(profile: readonly number[]): string {
	const outside = profile.slice(1).map(() => profile[0] ?? 0);
	return [...outside, ...profile].join(" ");
}

/** Lights what is drawn so far from the top left, as if its edges sloped down. */
function BevelledEdges(props: { bevel: Bevel }) {
	return (
		<>
			<feGaussianBlur in="face" stdDeviation={props.bevel.width / 2} />
			<feComponentTransfer result="relief">
				<feFuncA type="table" tableValues={profileTable(props.bevel.profile)} />
			</feComponentTransfer>
			<feDiffuseLighting
				in="relief"
				surfaceScale={String(props.bevel.height)}
				diffuseConstant={String(LIGHT.constant)}
				result="light"
			>
				<feDistantLight azimuth="225" elevation={String(LIGHT.elevation)} />
			</feDiffuseLighting>
			<feComposite in="light" in2="face" operator="arithmetic" k1="1" result="shaded" />
			<feSpecularLighting
				in="relief"
				surfaceScale={String(props.bevel.height)}
				specularConstant="0.8"
				specularExponent="60"
				result="shine"
			>
				<feDistantLight azimuth="225" elevation={String(LIGHT.elevation)} />
			</feSpecularLighting>
			<feComposite in="shine" in2="face" operator="in" result="gleam" />
			<feMerge>
				<feMergeNode in="shaded" />
				<feMergeNode in="gleam" />
			</feMerge>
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
 * A filter, which styles name by `id`, that gives what is drawn in a frame its soft edges, bevel,
 * inner shadow and glow. `turn` is how far the frame is turned on the slide, in degrees.
 */
export function EffectFilter(props: {
	id: string;
	effects: DrawnEffects;
	bevel?: Bevel | null;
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
			<feOffset dx="0" dy="0" result="face" />
			<Show when={props.bevel}>{(bevel) => <BevelledEdges bevel={bevel()} />}</Show>
			<feOffset dx="0" dy="0" result="object" />
			<Show when={innerShadow()}>
				{(shadow) => <InnerShadow shadow={shadow()} turn={props.turn} />}
			</Show>
			<feOffset dx="0" dy="0" result="lit" />
			<Show when={props.effects.glow}>{(glow) => <GlowAround glow={glow()} />}</Show>
		</FilterFrame>
	);
}

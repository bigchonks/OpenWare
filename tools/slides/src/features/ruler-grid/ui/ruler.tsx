import { For, type JSX } from "solid-js";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { rulerMarks } from "../logic/ruler-marks.ts";
import "./ruler.css";

/** How long the marks of a ruler are, in pixels: those between its numbers, and those half way. */
const SHORT = 4;
const LONG = 8;
/** How thick a ruler is, in pixels, as ruler.css sets it, and where its numbers stand. */
const THICKNESS = 20;
const BASELINE = 14;

/** Into how many parts each unit divides. */
const DIVISIONS = { cm: 4, in: 8, pt: 1 } as const;

/** A ruler along a side of the slide, `length` points long, that starts `start` pixels from the ruler's own end. `children` lies on it, in pixels from the slide's edge. */
export function Ruler(props: {
	label: string;
	runs: "across" | "down";
	length: number;
	start: number;
	scale: number;
	children?: JSX.Element;
}) {
	const { name, points } = lengthUnit(navigator.language);
	const divisions = DIVISIONS[name];
	const marks = () =>
		rulerMarks({ length: props.length, scale: props.scale, unit: points, divisions });
	/** Every second mark is a long one. */
	const lengthAt = (index: number) => (((marks().length - 1) / 2 - index) % 2 === 0 ? LONG : SHORT);
	const place = () =>
		props.runs === "across"
			? `translate(${props.start} 0)`
			: // Drawn as the other ruler is, then turned so that it reads from the top down.
				`translate(0 ${props.start}) rotate(90) translate(0 ${-THICKNESS})`;
	return (
		<section class={`ruler ruler--${props.runs}`} aria-label={props.label}>
			<svg class="ruler__drawing" aria-hidden="true">
				<g transform={place()}>
					<rect
						class="ruler__slide"
						width={Math.max(0, props.length * props.scale)}
						height={THICKNESS}
					/>
					<For each={marks()}>
						{({ at, number }, index) =>
							number === undefined ? (
								<rect
									class="ruler__mark"
									x={at * props.scale}
									y={(THICKNESS - lengthAt(index())) / 2}
									width={1}
									height={lengthAt(index())}
								/>
							) : (
								<text class="ruler__number" x={at * props.scale} y={BASELINE}>
									{number}
								</text>
							)
						}
					</For>
					{props.children}
				</g>
			</svg>
		</section>
	);
}

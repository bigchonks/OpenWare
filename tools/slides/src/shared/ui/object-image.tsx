import { createMemo, createUniqueId, For, Show } from "solid-js";
import { BLUR, type ImageStep } from "../../model/image-steps.ts";
import { imageUrl } from "../../model/image-url.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { pathData } from "../../model/outline-path.ts";
import { placedImage } from "../../model/placed-image.ts";
import type { OutlinePart } from "../../model/shape-outline.ts";
import { svgMatrix } from "../svg-matrix.ts";

/** How each channel of the matrix of a filter leaves the opacity of a pixel as it is. */
const SAME_OPACITY = "0 0 0 1 0";

/** The kernel that sharpens by an amount: each pixel, moved away from the blur around it. */
function sharpeningKernel(amount: number): string {
	const around = BLUR.flatMap((down) => BLUR.map((across) => -amount * down * across));
	const middle = (around.length - 1) / 2;
	return around.map((share, at) => (at === middle ? share + 1 + amount : share)).join(" ");
}

/** What takes a channel to 1 for each of the 256 values that images have, but to 0 for the one given, from 0 to 1. */
function differenceTable(channel: number): string {
	const same = Math.round(channel * 255);
	return Array.from({ length: 256 }, (_, value) => (value === same ? 0 : 1)).join(" ");
}

/** One step of the filter, on what the step before gives. */
function FilterStep(props: { step: ImageStep }) {
	const { step } = props;
	if (step.kind === "mix") {
		const rows = step.channels.map(
			([red, green, blue, added]) => `${red} ${green} ${blue} 0 ${added}`,
		);
		return <feColorMatrix type="matrix" values={[...rows, SAME_OPACITY].join(" ")} />;
	}
	if (step.kind === "sharpen") {
		return (
			<feConvolveMatrix
				order={String(BLUR.length)}
				kernelMatrix={sharpeningKernel(step.amount)}
				divisor="1"
				edgeMode="duplicate"
				preserveAlpha="true"
			/>
		);
	}
	const [red, green, blue] = step.colour;
	return (
		<>
			<feComponentTransfer in="SourceGraphic">
				<feFuncR type="discrete" tableValues={differenceTable(red)} />
				<feFuncG type="discrete" tableValues={differenceTable(green)} />
				<feFuncB type="discrete" tableValues={differenceTable(blue)} />
			</feComponentTransfer>
			{/* What has the colour differs from it in no channel, and so gets no opacity. */}
			<feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  255 255 255 0 0" />
			<feComposite in="SourceGraphic" operator="in" />
		</>
	);
}

/** A filter, which attributes name by `id`, that changes an image by some steps. */
function ImageFilter(props: { id: string; steps: readonly ImageStep[] }) {
	return (
		<filter id={props.id} x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
			<For each={props.steps}>{(step) => <FilterStep step={step} />}</For>
		</filter>
	);
}

/** The image at `path` inside an object's outline, over its fill, `paint`. A crop makes it larger than the object's frame, or smaller. */
export function ObjectImage(props: {
	object: DrawnObject;
	path: string;
	parts: readonly OutlinePart[];
	paint: string;
}) {
	const id = createUniqueId();
	const filled = () => props.parts.filter(({ isFilled }) => isFilled);
	const placed = createMemo(() => placedImage(props.object));
	const place = () => {
		const { left, top, width, height } = placed().area;
		return { x: left, y: top, width, height };
	};
	const isAdjusted = () => placed().steps.length > 0;
	return (
		<>
			<Show when={isAdjusted()}>
				<ImageFilter id={`${id}-filter`} steps={placed().steps} />
			</Show>
			<clipPath id={id}>
				<For each={filled()}>{({ path }) => <path d={pathData(path)} clip-rule="evenodd" />}</For>
			</clipPath>
			<For each={filled()}>
				{({ path }) => (
					<path d={pathData(path)} fill-rule="evenodd" style={{ fill: props.paint }} />
				)}
			</For>
			<g clip-path={`url(#${id})`}>
				<image
					href={imageUrl(props.path)}
					{...place()}
					filter={isAdjusted() ? `url(#${id}-filter)` : undefined}
					opacity={1 - placed().transparency / 100}
					transform={svgMatrix(placed().matrix)}
					preserveAspectRatio="none"
				/>
			</g>
		</>
	);
}

import { createMemo, createUniqueId, Show } from "solid-js";
import type { DrawnFill } from "../../../model/fill.ts";
import { fillTile } from "../../../model/fill-tile.ts";
import { imageUrl } from "../../../model/image-url.ts";
import { placedFillImage } from "../../../model/placed-image.ts";
import { GradientPaint } from "../../../shared/ui/gradient-paint.tsx";
import { TilePaint } from "../../../shared/ui/tile-paint.tsx";
import "./background-paint.css";

/** What a background that is more than a colour shows over a page: its gradient, its picture, or what it repeats. */
export function BackgroundPaint(props: {
	fill: DrawnFill;
	size: { readonly width: number; readonly height: number };
}) {
	const id = createUniqueId();
	const area = () => ({ left: 0, top: 0, ...props.size, isPage: true });
	const tile = createMemo(() => fillTile(props.fill, area()));
	/** The picture that is stretched over the page. */
	const image = () => (tile() === null ? props.fill.image : null);
	const placed = () => placedFillImage(props.fill.layout, area());
	const place = () => {
		const { left, top, width, height } = placed().area;
		return { x: left, y: top, width, height };
	};
	return (
		<Show when={props.fill.gradient !== null || tile() !== null || image() !== null}>
			<svg class="background-paint" aria-hidden="true">
				<Show when={props.fill.gradient}>
					{(gradient) => <GradientPaint id={id} gradient={gradient()} area={area()} />}
				</Show>
				<Show when={tile()}>{(repeated) => <TilePaint id={id} tile={repeated()} />}</Show>
				<Show when={image()} fallback={<rect width="100%" height="100%" fill={`url(#${id})`} />}>
					{(path) => (
						<image
							href={imageUrl(path())}
							{...place()}
							opacity={1 - placed().transparency / 100}
							preserveAspectRatio="none"
						/>
					)}
				</Show>
			</svg>
		</Show>
	);
}

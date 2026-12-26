import { createUniqueId, Show } from "solid-js";
import { cssColour } from "../../../shared/css-colour.ts";
import { svgPaint } from "../../../shared/svg-paint.ts";
import { GradientPaint } from "../../../shared/ui/gradient-paint.tsx";
import { t } from "../../../text.ts";
import { type ShapeStyle, styleLook } from "../state.ts";
import "./style-picture.css";

/** A small shape with text in one of the gallery's styles, in the colours of the current slide. */
export function StylePicture(props: { style: ShapeStyle }) {
	const id = createUniqueId();
	return (
		<Show when={styleLook(props.style)}>
			{(look) => (
				<svg class="style-picture" viewBox="0 0 44 26" aria-hidden="true">
					<Show when={look().fill.gradient}>
						{(gradient) => <GradientPaint id={`${id}-fill`} gradient={gradient()} />}
					</Show>
					<Show when={look().line.gradient}>
						{(gradient) => <GradientPaint id={`${id}-line`} gradient={gradient()} />}
					</Show>
					<rect
						x="4"
						y="4"
						width="36"
						height="18"
						rx="2"
						style={{
							fill: svgPaint(look().fill, `${id}-fill`),
							stroke: svgPaint(look().line, `${id}-line`),
							"stroke-width": `${look().line.width}px`,
						}}
					/>
					<text x="22" y="17" text-anchor="middle" style={{ fill: cssColour(look().text) }}>
						{t("shape-styles.sample")}
					</text>
				</svg>
			)}
		</Show>
	);
}

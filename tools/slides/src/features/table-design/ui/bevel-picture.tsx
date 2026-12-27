import { createUniqueId, Show } from "solid-js";
import { readBevel } from "../../../model/bevel.ts";
import { themeColour } from "../../../model/colour.ts";
import { currentSlide } from "../../../model/document.ts";
import { NO_EFFECTS } from "../../../model/visual-effects.ts";
import type { XmlElement } from "../../../model/xml.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { EffectFilter } from "../../../shared/ui/effect-filter.tsx";
import "./bevel-picture.css";

const CELL = { width: 40, height: 28 };

/** A small cell with a bevel of the gallery, in the colours of the current slide. */
export function BevelPicture(props: { bevel: XmlElement }) {
	const id = createUniqueId();
	return (
		<Show when={currentSlide()?.colours}>
			{(colours) => (
				<svg class="bevel-picture" viewBox="-4 -4 48 36" aria-hidden="true">
					<EffectFilter
						id={id}
						effects={NO_EFFECTS}
						bevel={readBevel(props.bevel)}
						turn={0}
						{...CELL}
					/>
					<rect
						{...CELL}
						style={{
							fill: cssColour(themeColour("accent1", colours())),
							filter: `url(#${id})`,
						}}
					/>
				</svg>
			)}
		</Show>
	);
}

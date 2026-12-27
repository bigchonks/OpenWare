import { Show } from "solid-js";
import { themeColour } from "../../../model/colour.ts";
import { currentSlide } from "../../../model/document.ts";
import type { XmlElement } from "../../../model/xml.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { EffectShape } from "../../../shared/ui/effect-shape.tsx";
import { effectLook } from "../state.ts";

/** A small shape with an effect of a gallery, in the colours of the current slide. */
export function EffectPicture(props: { effect: XmlElement }) {
	return (
		<Show when={currentSlide()?.colours}>
			{(colours) => (
				<EffectShape
					effects={effectLook(props.effect, colours())}
					colour={cssColour(themeColour("accent1", colours()))}
				/>
			)}
		</Show>
	);
}

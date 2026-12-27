import { Show } from "solid-js";
import type { EffectScheme } from "../../../model/effect-formats.ts";
import { EffectShape } from "../../../shared/ui/effect-shape.tsx";
import { effectSchemeLook } from "../state.ts";

/** A sample shape with the outline and effects of a scheme's intense style, in the theme's colours. */
export function EffectSchemePicture(props: { scheme: EffectScheme }) {
	return <Show when={effectSchemeLook(props.scheme)}>{(look) => <EffectShape {...look()} />}</Show>;
}

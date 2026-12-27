import { onMount, Show } from "solid-js";
import { listen } from "../../../model/listen.ts";
import { onlyPicture } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { t } from "../../../text.ts";
import { isPickingColour, setPickingColour } from "../state.ts";
import "./transparent-colour-layer.css";

/** What the layer works with: `region` is the slide editor, which gets the focus back, and `scale` how many pixels a point takes. */
interface LayerProps {
	readonly session: Session;
	readonly region: HTMLElement | undefined;
	readonly scale: number;
}

/** Takes the one click that chooses the colour, or Escape. */
function PickingLayer(props: LayerProps) {
	let layer: HTMLDivElement | undefined;
	const end = () => {
		setPickingColour(false);
		props.region?.focus({ preventScroll: true });
	};
	const pick = (event: MouseEvent) => {
		// The slide under the layer would select what is clicked.
		event.preventDefault();
		event.stopPropagation();
		if (event.button !== 0 || layer === undefined) return;
		const point = pointOnLayer(event, layer, props.scale);
		end();
		runCommand(props.session, "picture.set-transparent-colour", { ...point });
	};
	const press = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return;
		event.preventDefault();
		event.stopPropagation();
		end();
	};
	listen(() => layer, "mousedown", pick);
	listen(() => layer, "keydown", press);
	listen(
		() => layer,
		"blur",
		() => setPickingColour(false),
	);
	onMount(() => layer?.focus({ preventScroll: true }));
	return (
		<div
			ref={layer}
			class="transparent-colour-layer"
			role="application"
			aria-label={t("picture.set-transparent-colour")}
			tabindex="-1"
		/>
	);
}

/** Lies over the slide once Set Transparent Colour is chosen, until a click on the picture chooses the colour that becomes transparent. */
export function TransparentColourLayer(props: LayerProps) {
	return (
		<Show when={isPickingColour() && onlyPicture() !== undefined}>
			<PickingLayer {...props} />
		</Show>
	);
}

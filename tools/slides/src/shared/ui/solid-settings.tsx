import type { SlidesColour } from "@openware/tool-sdk/headless";
import { createSignal, type JSX } from "solid-js";
import { TransparencyField } from "./transparency-field.tsx";
import "./solid-settings.css";

/** The colour of a solid fill or line, which `colourMenu` changes, and its transparency. */
export function SolidSettings(props: {
	colour: SlidesColour | null;
	colourMenu: JSX.Element;
	onTransparency: (value: number) => void;
}) {
	/** The transparency while its slider or number is being changed. */
	const [draft, setDraft] = createSignal<number | null>(null);
	const transparency = () => draft() ?? props.colour?.transparency ?? 0;
	const commit = (value: number) => {
		props.onTransparency(value);
		setDraft(null);
	};
	return (
		<div class="solid-settings">
			<div class="solid-settings__colour">
				{props.colourMenu}
				<span
					class="solid-settings__sample"
					style={{ "background-color": props.colour?.hex, opacity: 1 - transparency() / 100 }}
				/>
			</div>
			<TransparencyField value={transparency()} onInput={setDraft} onCommit={commit} />
		</div>
	);
}

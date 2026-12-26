import { createUniqueId, For } from "solid-js";
import { TickBox } from "./tick-box.tsx";

/** Settings that are on or off, as boxes to tick under a heading. */
export function TickBoxes<Name extends string>(props: {
	heading: string;
	class?: string;
	names: readonly Name[];
	labelOf: (name: Name) => string;
	/** Whether a setting is on, or null where that differs or is left open. */
	isOn: (name: Name) => boolean | null;
	/** Gets the setting that changed, by its name. */
	onChange: (changed: Readonly<Record<string, boolean>>) => void;
}) {
	const id = createUniqueId();
	return (
		<fieldset class={props.class} aria-labelledby={id}>
			<legend id={id}>{props.heading}</legend>
			<For each={props.names}>
				{(name) => (
					<TickBox
						label={props.labelOf(name)}
						checked={props.isOn(name)}
						onChange={(checked) => props.onChange({ [name]: checked })}
					/>
				)}
			</For>
		</fieldset>
	);
}

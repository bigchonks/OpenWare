import type { PressOptions } from "@openware/tool-sdk/headless";
import { For } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import type { OPTION_CHOICES } from "../../../model/option-arguments.ts";
import type { SwitchName } from "../../../model/options.ts";
import { DialogPart } from "../../../shared/ui/dialog-part.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { OptionList } from "./option-list.tsx";

/** What the tabs of the dialog are given. */
export interface OptionProps {
	readonly options: PressOptions;
	/** Gets the option that changed, by its name. */
	readonly onChange: (changed: Arguments) => void;
}

/** Options under their heading: those with a list, then those that are on or off. */
export function OptionGroup(
	props: OptionProps & {
		heading: string;
		lists?: readonly (keyof typeof OPTION_CHOICES)[];
		switches?: readonly SwitchName[];
	},
) {
	return (
		<DialogPart heading={props.heading}>
			<For each={props.lists}>
				{(name) => (
					<OptionList name={name} chosen={props.options[name]} onChange={props.onChange} />
				)}
			</For>
			<For each={props.switches}>
				{(name) => (
					<TickBox
						label={t(`options.${name}`)}
						checked={props.options[name]}
						onChange={(isOn) => props.onChange({ [name]: isOn })}
					/>
				)}
			</For>
		</DialogPart>
	);
}

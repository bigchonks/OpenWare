import { For } from "solid-js";
import { DialogPart } from "../../../shared/ui/dialog-part.tsx";
import { t } from "../../../text.ts";
import type { OptionProps } from "./option-group.tsx";

const NAMES = ["userName", "initials"] as const;

/** Whom Press writes under. */
export function GeneralTab(props: OptionProps) {
	return (
		<DialogPart heading={t("options.personalise")}>
			<For each={NAMES}>
				{(name) => (
					<label class="field">
						{t(`options.${name}`)}
						<input
							type="text"
							autocomplete="off"
							spellcheck={false}
							value={props.options[name]}
							onInput={(event) => props.onChange({ [name]: event.currentTarget.value })}
						/>
					</label>
				)}
			</For>
		</DialogPart>
	);
}

import { For } from "solid-js";
import { type FromText, MOST_FROM_TEXT, TEXT_SIDES } from "../../model/text-spaces.ts";
import { t } from "../../text.ts";
import { LengthField } from "./length-field.tsx";
import "./border-spaces.css";

/** How far the border at each side is from what it goes round, under a heading. */
export function BorderSpaces(props: {
	heading: string;
	spaces: FromText;
	onChange: (spaces: FromText) => void;
}) {
	const change = (side: keyof FromText, typed: number) => {
		if (!Number.isFinite(typed)) return;
		const space = Math.round(Math.min(MOST_FROM_TEXT, Math.max(0, typed)));
		props.onChange({ ...props.spaces, [side]: space });
	};
	return (
		<fieldset class="border-spaces">
			<legend>{props.heading}</legend>
			<For each={TEXT_SIDES}>
				{(side) => (
					<LengthField
						label={t(`borders.from-text-${side}`)}
						unit="pt"
						value={props.spaces[side]}
						range={[0, MOST_FROM_TEXT]}
						step={1}
						onType={(value) => change(side, value)}
					/>
				)}
			</For>
		</fieldset>
	);
}

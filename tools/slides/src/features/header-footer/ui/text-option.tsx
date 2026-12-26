import { CheckField } from "../../../shared/ui/check-field.tsx";
import { TextField } from "../../../shared/ui/text-field.tsx";
import "./text-option.css";

/** A header or footer to show, with the box for its text below it, which takes typing while it is on. */
export function TextOption(props: {
	label: string;
	textLabel: string;
	isShown: boolean;
	text: string;
	onShow: (isShown: boolean) => void;
	onType: (text: string) => void;
}) {
	return (
		<div class="text-option">
			<CheckField label={props.label} checked={props.isShown} onChange={props.onShow} />
			<div class="text-option__text">
				<TextField
					label={props.textLabel}
					value={props.text}
					disabled={!props.isShown}
					onType={props.onType}
				/>
			</div>
		</div>
	);
}

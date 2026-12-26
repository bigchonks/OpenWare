import { createMemo } from "solid-js";
import { showStyleSamples, styleChoices } from "../../model/style-list.ts";
import { ComboBox } from "./combo-box.tsx";

/** A box to choose or type the name of a style, which lists each drawn in the style. */
export function StyleBox(props: {
	label: string;
	/** The name of the style it has, "" for several. */
	value: string;
	/** What it reads for that style. */
	shown: string;
	disabled: boolean;
	isInDialog?: boolean;
	/** Whether what is typed goes on as the first style that starts so. */
	completes: boolean;
	onReady?: (input: HTMLInputElement) => void;
	onChoose: (style: string) => void;
}) {
	const groups = createMemo(() => [
		{
			label: "",
			choices: styleChoices().map((choice) => ({
				value: choice.value,
				label: choice.label,
				get sample() {
					return choice.sample;
				},
				isOnPaper: true,
			})),
		},
	]);
	return (
		<ComboBox
			label={props.label}
			value={props.value}
			shown={props.shown}
			groups={groups()}
			disabled={props.disabled}
			isInDialog={props.isInDialog === true}
			completes={props.completes}
			onReady={(input) => props.onReady?.(input)}
			onOpen={() => void showStyleSamples()}
			onChoose={props.onChoose}
		/>
	);
}

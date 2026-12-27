import { Index } from "solid-js";
import { LabelledList } from "./labelled-list.tsx";
import { ListOption } from "./list-option.tsx";
import "./name-list.css";

/** A list of names to choose one from. Enter or a double-click takes the chosen one, where the list has it do so. */
export function NameList(props: {
	label: string;
	names: readonly string[];
	/** The index of the chosen name, or -1 for none. */
	at: number;
	onChoose: (name: string) => void;
	onAccept?: () => void;
}) {
	const choose = (index: number) => {
		const name = props.names[index];
		if (name !== undefined) props.onChoose(name);
	};
	return (
		<LabelledList
			label={props.label}
			labelClass="name-list__label"
			class="name-list__names"
			count={props.names.length}
			at={props.at}
			onMove={choose}
			onAccept={props.onAccept}
		>
			{(optionId) => (
				<Index each={props.names}>
					{(name, index) => (
						<ListOption
							id={optionId(index)}
							class="name-list__name"
							isActive={index === props.at}
							onChoose={() => choose(index)}
						>
							{name()}
						</ListOption>
					)}
				</Index>
			)}
		</LabelledList>
	);
}

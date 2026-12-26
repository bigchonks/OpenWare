import { For } from "solid-js";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import { specialCharacters } from "../logic/special-characters.ts";
import "./special-list.css";

/** The special characters, each shown before its name and with its key after it. */
export function SpecialList(props: {
	chosen: string;
	onChoose: (name: string) => void;
	onInsert: () => void;
}) {
	const listed = specialCharacters();
	const chooseAt = (index: number) => {
		const special = listed[index];
		if (special !== undefined) props.onChoose(special.name);
	};
	return (
		<LabelledList
			label={t("symbols.character")}
			labelClass="special-list__label"
			class="special-list__items"
			count={listed.length}
			at={listed.findIndex(({ name }) => name === props.chosen)}
			onMove={chooseAt}
			onAccept={props.onInsert}
		>
			{(optionId) => (
				<For each={listed}>
					{({ name, character, shortcut }, index) => (
						<ListOption
							id={optionId(index())}
							class="special-list__item"
							isActive={name === props.chosen}
							onChoose={() => props.onChoose(name)}
						>
							<span class="special-list__character" aria-hidden="true">
								{character}
							</span>
							<span>{t(`symbols.special-${name}`)}</span>
							<span class="special-list__key" aria-hidden="true">
								{shortcut}
							</span>
						</ListOption>
					)}
				</For>
			)}
		</LabelledList>
	);
}

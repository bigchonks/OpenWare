import { Index } from "solid-js";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import "./suggestion-list.css";

/** What the list holds where a misspelt word has no suggestions. */
function NoSuggestions() {
	return (
		<div role="option" tabIndex={-1} aria-selected={false} aria-disabled={true}>
			{t("spelling.no-suggestions")}
		</div>
	);
}

/** The words that may take a misspelt one's place. Enter or a double-click changes the word to the chosen one. */
export function SuggestionList(props: {
	suggestions: readonly string[];
	chosen: string;
	onChoose: (word: string) => void;
	onAccept: () => void;
}) {
	const at = () => props.suggestions.indexOf(props.chosen);
	const choose = (index: number) => {
		const word = props.suggestions[index];
		if (word !== undefined) props.onChoose(word);
	};
	return (
		<LabelledList
			label={t("spelling.suggestions")}
			labelClass="suggestion-list__label"
			class="suggestion-list__words"
			count={props.suggestions.length}
			at={at()}
			onMove={choose}
			onAccept={props.onAccept}
		>
			{(optionId) => (
				<Index each={props.suggestions} fallback={<NoSuggestions />}>
					{(word, index) => (
						<ListOption
							id={optionId(index)}
							class="suggestion-list__word"
							isActive={index === at()}
							onChoose={() => choose(index)}
						>
							{word()}
						</ListOption>
					)}
				</Index>
			)}
		</LabelledList>
	);
}

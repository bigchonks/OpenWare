import { Index } from "solid-js";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import "./bookmark-list.css";

/** The names of the document's bookmarks. Enter or a double-click takes the chosen one. */
export function BookmarkList(props: {
	names: readonly string[];
	/** The index of the chosen name, or -1 for none. */
	at: number;
	onChoose: (name: string) => void;
	onAccept: () => void;
}) {
	const choose = (index: number) => {
		const name = props.names[index];
		if (name !== undefined) props.onChoose(name);
	};
	return (
		<LabelledList
			label={t("bookmarks.list")}
			labelClass="bookmark-list__label"
			class="bookmark-list__names"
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
							class="bookmark-list__name"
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

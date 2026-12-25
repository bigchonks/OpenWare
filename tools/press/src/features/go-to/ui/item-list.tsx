import { For } from "solid-js";
import { ITEM_KINDS, type ItemKind } from "../../../model/browsing.ts";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import "./item-list.css";

/** The kinds of item that Go To goes to, one of them chosen. */
export function ItemList(props: { chosen: ItemKind; onChoose: (kind: ItemKind) => void }) {
	const chooseAt = (index: number) => {
		const kind = ITEM_KINDS[index];
		if (kind !== undefined) props.onChoose(kind);
	};
	return (
		<LabelledList
			label={t("go-to.what")}
			labelClass="item-list__label"
			class="item-list__items"
			count={ITEM_KINDS.length}
			at={ITEM_KINDS.indexOf(props.chosen)}
			onMove={chooseAt}
		>
			{(optionId) => (
				<For each={ITEM_KINDS}>
					{(kind, index) => (
						<ListOption
							id={optionId(index())}
							class="item-list__item"
							isActive={kind === props.chosen}
							onChoose={() => props.onChoose(kind)}
						>
							{t(`go-to.kind-${kind}`)}
						</ListOption>
					)}
				</For>
			)}
		</LabelledList>
	);
}

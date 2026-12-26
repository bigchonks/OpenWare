import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import { type KeySettings, ORDERS, SORT_TYPES, type SortChoice } from "../state.ts";

/** What a key sorts by while it is not set. */
const NONE = "";

/** One key of the dialog: what it sorts by, how that is compared, and in which order. */
export function SortKey(props: {
	label: string;
	choices: readonly SortChoice[];
	/** The key, or undefined while none is set. */
	settings: KeySettings | undefined;
	/** Whether it may be left out. */
	isOptional?: boolean;
	disabled?: boolean;
	/** Gets the key once it is changed, or undefined to leave it out. */
	onChange: (settings: KeySettings | undefined) => void;
}) {
	const values = () => [
		...(props.isOptional ? [NONE] : []),
		...props.choices.map(({ value }) => value),
	];
	const nameOf = (value: string) =>
		props.choices.find((each) => each.value === value)?.label ?? t("sort.none");
	const shown = (): KeySettings =>
		props.settings ?? { sortBy: NONE, type: "Text", order: "Ascending" };
	const change = (changed: Partial<KeySettings>) => {
		const next = { ...shown(), ...changed };
		props.onChange(next.sortBy === NONE ? undefined : next);
	};
	const isUnset = () => props.settings === undefined;
	return (
		<fieldset class="sort-dialog__key" aria-label={props.label}>
			<ListSetting
				label={props.label}
				choices={values()}
				chosen={shown().sortBy}
				nameOf={nameOf}
				disabled={props.disabled === true}
				onChoose={(sortBy) => change({ sortBy })}
			/>
			<ListSetting
				label={t("sort.type")}
				choices={SORT_TYPES}
				chosen={shown().type}
				nameOf={(type) => t(`sort.type-${type}`)}
				disabled={isUnset()}
				onChoose={(type) => change({ type })}
			/>
			<RadioChoices
				label={t("sort.order")}
				choices={ORDERS.map((each) => [each, t(`sort.order-${each}`)] as const)}
				chosen={shown().order}
				disabled={isUnset()}
				onChoose={(order) => change({ order })}
			/>
		</fieldset>
	);
}

import type { HandoutLayout } from "../../model/pdf-slide-sheets.ts";
import type { SheetSettings } from "../../model/sheet-arguments.ts";
import { t } from "../../text.ts";
import { RadioGroup } from "./radio-group.tsx";

/** The fewest slides on a handout's page that run in an order to choose. */
const LEAST_ORDERED = 4;

/** The order in which slides fill a handout's page, where it has enough of them for one. */
export function HandoutOrder(props: {
	settings: Pick<SheetSettings, "what" | "perPage" | "order">;
	onChange: (order: HandoutLayout["order"]) => void;
}) {
	return (
		<RadioGroup
			label={t("handout.order")}
			value={props.settings.order}
			choices={[
				{ value: "horizontal", label: t("handout.order-horizontal") },
				{ value: "vertical", label: t("handout.order-vertical") },
			]}
			disabled={props.settings.what !== "handouts" || props.settings.perPage < LEAST_ORDERED}
			onChange={props.onChange}
		/>
	);
}

import { LINE_WIDTHS } from "../../model/box-settings.ts";
import { t } from "../../text.ts";
import { ListSetting } from "./list-setting.tsx";

/** How each width is written. */
const WIDTH_SIGNS: Readonly<Record<number, string>> = {
	0.25: "¼",
	0.5: "½",
	0.75: "¾",
	1.5: "1½",
	2.25: "2¼",
	4.5: "4½",
};

function widthLabel(width: number): string {
	return t("borders.points", { size: WIDTH_SIGNS[width] ?? width });
}

/** The width of a border's line, from those that there are. */
export function LineWidth(props: { width: number | null; onChoose: (width: number) => void }) {
	const chosen = () => LINE_WIDTHS.find((each) => each === props.width) ?? null;
	return (
		<ListSetting
			label={t("borders.width")}
			choices={LINE_WIDTHS}
			chosen={chosen()}
			nameOf={widthLabel}
			onChoose={props.onChoose}
		/>
	);
}

import { For } from "solid-js";
import { LINE_STYLES, type LineStyle } from "../../model/box-elements.ts";
import { t } from "../../text.ts";
import { LabelledList } from "./labelled-list.tsx";
import { LineSample } from "./line-sample.tsx";
import { ListOption } from "./list-option.tsx";
import "./line-styles.css";

/** The lines that a border can be drawn with, each as it looks. */
export function LineStyles(props: {
	/** The chosen one, or null where it differs in what is selected. */
	chosen: LineStyle | null;
	onChoose: (style: LineStyle) => void;
}) {
	const at = () => (props.chosen === null ? -1 : LINE_STYLES.indexOf(props.chosen));
	const choose = (index: number) => {
		const style = LINE_STYLES[index];
		if (style !== undefined) props.onChoose(style);
	};
	return (
		<LabelledList
			label={t("borders.style")}
			labelClass="line-styles__label"
			class="line-styles__list"
			count={LINE_STYLES.length}
			at={at()}
			onMove={choose}
		>
			{(optionId) => (
				<For each={LINE_STYLES}>
					{(style, index) => (
						<ListOption
							id={optionId(index())}
							class="line-styles__line"
							isActive={index() === at()}
							onChoose={() => choose(index())}
						>
							{t(`borders.line-${style}`)}
							<LineSample style={style} />
						</ListOption>
					)}
				</For>
			)}
		</LabelledList>
	);
}

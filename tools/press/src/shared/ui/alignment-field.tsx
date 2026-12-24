import { For } from "solid-js";
import { ALIGNMENTS, type LabelAlignment } from "../../model/label-format.ts";
import { t } from "../../text.ts";

/** The choice of how a bullet or number sits at its position. */
export function AlignmentField(props: {
	alignment: LabelAlignment;
	onChoose: (alignment: LabelAlignment) => void;
}) {
	const choose = (name: string) =>
		props.onChoose(ALIGNMENTS.find((each) => each === name) ?? "Left");
	return (
		<label class="field">
			{t("list-label.alignment")}
			<select value={props.alignment} onChange={(event) => choose(event.currentTarget.value)}>
				<For each={ALIGNMENTS}>
					{(alignment) => <option value={alignment}>{t(`list-label.${alignment}`)}</option>}
				</For>
			</select>
		</label>
	);
}

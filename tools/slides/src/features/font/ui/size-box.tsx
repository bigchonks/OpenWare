import { runCommand, type Session } from "../../../model/session.ts";
import { t } from "../../../text.ts";
import { SIZES } from "../state.ts";
import { ChoiceBox } from "./choice-box.tsx";

const LISTED = [
	{ label: "", choices: SIZES.map((size) => ({ value: String(size), label: String(size) })) },
];

/** The number typed in the box, with a point or a comma before its decimal; not a number for an empty box. */
function typedSize(text: string): number {
	return Number.parseFloat(text.trim().replace(",", "."));
}

/** The Font Size box: shows the text's size in points and takes another, from its list or typed. */
export function SizeBox(props: { session: Session; size: number | null; disabled: boolean }) {
	return (
		<ChoiceBox
			label={t("font.size")}
			value={props.size === null ? "" : String(props.size)}
			groups={LISTED}
			disabled={props.disabled}
			isNarrow
			onChoose={(text) => runCommand(props.session, "text.font-size", { size: typedSize(text) })}
		/>
	);
}

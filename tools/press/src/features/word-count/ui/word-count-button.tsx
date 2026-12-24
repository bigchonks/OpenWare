import type { MenuAction } from "../../../model/menu-action.ts";
import { t } from "../../../text.ts";
import "./word-count-button.css";

/** The number of words in the status bar, which opens the Word Count dialog. */
export function WordCountButton(props: { text: string; action: MenuAction }) {
	const tip = () =>
		t("button.tip", {
			label: props.action.label,
			shortcut: props.action.shortcuts?.[0] ?? "",
		});
	return (
		<button
			type="button"
			class="quiet word-count-button"
			title={tip()}
			disabled={props.action.disabled}
			onClick={() => props.action.run?.()}
		>
			{props.text}
		</button>
	);
}

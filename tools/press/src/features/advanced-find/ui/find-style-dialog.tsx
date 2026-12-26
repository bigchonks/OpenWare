import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { t } from "../../../text.ts";
import { acceptFormat, closeFormat, formatDialog, formatOpened, styleNames } from "../state.ts";

/** Asks for the style that text is found by, or gets as it is replaced. */
export function FindStyleDialog(props: { session: HeadlessSession }) {
	const [style, setStyle] = createSignal<string | null>(null);
	const isOpen = () => formatDialog()?.kind === "style";
	const title = () =>
		formatDialog()?.box === "replace"
			? t("advanced-find.replace-style-title")
			: t("advanced-find.style-title");
	const accept = () => {
		const chosen = style();
		if (chosen === null) closeFormat();
		else void acceptFormat(props.session, { style: chosen });
	};
	return (
		<DefineDialog
			open={isOpen()}
			title={title()}
			onOpen={() => setStyle(formatOpened().style ?? null)}
			onAccept={accept}
			onClose={closeFormat}
		>
			<ListSetting
				label={t("styles.style")}
				choices={styleNames()}
				chosen={style()}
				nameOf={(name) => name}
				onChoose={setStyle}
			/>
		</DefineDialog>
	);
}

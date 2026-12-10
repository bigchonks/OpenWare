import type { Openware } from "@openware/tool-sdk";
import { Show } from "solid-js";
import { interfaceSession } from "../../../model/command.ts";
import { NameDialog } from "../../../shared/ui/name-dialog.tsx";
import { t } from "../../../text.ts";
import { exportingLabels, setExportingLabels } from "../state.ts";

/** Export Labels: a File name, whose extension picks the format, and Export. */
export function ExportLabelsDialog(props: { openware: Openware }) {
	const save = async (name: string) => {
		const file = await interfaceSession().save({ format: "labels", name });
		await props.openware.files.save({ name: file.name, data: file.bytes, type: "text/plain" });
	};
	return (
		<Show when={exportingLabels()}>
			<NameDialog
				title={t("Export Labels")}
				label={t("File name")}
				value="labels.txt"
				ok={t("Export")}
				onOk={(name) => void save(name)}
				onClose={() => setExportingLabels(false)}
			/>
		</Show>
	);
}

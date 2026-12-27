import { createSignal } from "solid-js";
import type { TemplateName } from "../../../model/document-templates.ts";
import type { Host } from "../../../model/write-file.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { t } from "../../../text.ts";
import { browseTemplates, closeTemplates, createFrom, isChoosingTemplate } from "../state.ts";
import { TemplateGrid } from "./template-grid.tsx";

/** Asks which template a new document starts from: a built-in one, or a file of the user's. */
export function NewDocumentDialog(props: { host: Host }) {
	const [chosen, setChosen] = createSignal<TemplateName>("Letter");
	const create = () => void createFrom(props.host.session, chosen());
	return (
		<DefineDialog
			open={isChoosingTemplate()}
			title={t("templates.title")}
			isWide
			acceptLabel={t("templates.create")}
			others={
				<button type="button" onClick={() => void browseTemplates(props.host)}>
					{t("templates.browse")}
				</button>
			}
			onOpen={() => setChosen("Letter")}
			onAccept={create}
			onClose={closeTemplates}
		>
			<TemplateGrid chosen={chosen()} onChoose={setChosen} onAccept={create} />
		</DefineDialog>
	);
}

import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { t } from "../../../text.ts";
import { acceptLayout, closeLayout, settingLayout } from "../state.ts";
import { SizeTab } from "./size-tab.tsx";

/** The tabs of the dialog, of which Press can do the last one so far. */
function layoutTabs() {
	return [
		{ key: "position", label: t("object-size.position"), disabled: true },
		{ key: "wrapping", label: t("object-size.wrapping"), disabled: true },
		{ key: "size", label: t("object-size.size") },
	] as const;
}

/** Asks how the selected objects are laid out, and stays open on a problem with it. */
export function LayoutDialog(props: { session: HeadlessSession }) {
	const id = createUniqueId();
	const [typed, setTyped] = createSignal<Arguments>({});
	return (
		<DefineDialog
			open={settingLayout()}
			title={t("object-size.layout")}
			isWide={true}
			onOpen={() => setTyped({})}
			onAccept={() => void acceptLayout(props.session, typed())}
			onClose={closeLayout}
		>
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("object-size.layout")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={layoutTabs()}
				chosen="size"
				onChoose={() => undefined}
			/>
			<div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-size`}>
				<SizeTab typed={typed()} onType={setTyped} />
			</div>
		</DefineDialog>
	);
}

import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, createUniqueId, Show } from "solid-js";
import { changedFormat } from "../../../model/changed-format.ts";
import type { Arguments } from "../../../model/command.ts";
import { closeFontDialog, fontTab, isFontOpen, openFontTab } from "../../../model/font-dialog.ts";
import { formatTarget } from "../../../model/format-target.ts";
import { typedSettings } from "../../../model/typed-settings.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { SetDefaultDialog } from "../../../shared/ui/set-default-dialog.tsx";
import { t } from "../../../text.ts";
import { acceptFont, acceptFontDefault, defaultQuestion, shownFont } from "../state.ts";
import { AdvancedTab } from "./advanced-tab.tsx";
import { FontPreview } from "./font-preview.tsx";
import { FontTab } from "./font-tab.tsx";
import "./font-dialog.css";

/** The tabs, the preview and the button under it. `typed` holds the settings changed, by the names the command takes. */
function FontForm(props: {
	typed: Arguments;
	onType: (typed: Arguments) => void;
	onSetDefault: () => void;
}) {
	const id = createUniqueId();
	const tab = () => fontTab() ?? "font";
	const settings = typedSettings(shownFont, () => props.typed);
	const change = (changed: Arguments) => props.onType(changedFormat(props.typed, changed));
	return (
		<div class="font-dialog">
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("font.font")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={[
					{ key: "font", label: t("font.font") },
					{ key: "advanced", label: t("font-dialog.advanced") },
				]}
				chosen={tab()}
				onChoose={openFontTab}
			/>
			<div
				id={`${id}-panel`}
				class="font-dialog__panel"
				role="tabpanel"
				aria-labelledby={`${id}-${tab()}`}
			>
				<Show
					when={tab() === "font"}
					fallback={<AdvancedTab settings={settings()} onChange={change} />}
				>
					<FontTab settings={settings()} onChange={change} />
				</Show>
				<FontPreview typed={props.typed} />
			</div>
			<Show when={formatTarget() === null}>
				<div>
					<button type="button" onClick={() => props.onSetDefault()}>
						{t("paragraph.set-default")}
					</button>
				</div>
			</Show>
		</div>
	);
}

/** Asks how the selected text is formatted, and stays open on a problem with it. */
export function FontDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Arguments>({});
	const [isAsking, setIsAsking] = createSignal(false);
	// Turning to the other tab opens nothing anew, which would empty them.
	const isOpen = createMemo(isFontOpen);
	const open = () => {
		setTyped({});
		setIsAsking(false);
	};
	return (
		<DefineDialog
			open={isOpen()}
			title={t("font.font")}
			onOpen={open}
			onAccept={() => void acceptFont(props.session, typed())}
			onClose={closeFontDialog}
			nested={
				<SetDefaultDialog
					open={isAsking()}
					title={t("font-dialog.set-default")}
					question={defaultQuestion()}
					onAccept={(scope) => void acceptFontDefault(props.session, typed(), scope)}
					onClose={() => setIsAsking(false)}
				/>
			}
		>
			<FontForm typed={typed()} onType={setTyped} onSetDefault={() => setIsAsking(true)} />
		</DefineDialog>
	);
}

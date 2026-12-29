import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, Show } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { formatTarget } from "../../../model/format-target.ts";
import {
	closeParagraphDialog,
	openParagraphTab,
	paragraphTab,
} from "../../../model/paragraph-dialog.ts";
import { openTabsDialog } from "../../../model/tabs-dialog.ts";
import { typedSettings } from "../../../model/typed-settings.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ParagraphTabs } from "../../../shared/ui/paragraph-tabs.tsx";
import { SetDefaultDialog } from "../../../shared/ui/set-default-dialog.tsx";
import { t } from "../../../text.ts";
import {
	acceptDefault,
	acceptParagraph,
	defaultQuestion,
	lockedSettings,
	shownSettings,
} from "../state.ts";
import { ParagraphPreview } from "./paragraph-preview.tsx";
import "./paragraph-dialog.css";

/** What is typed without the settings that go back to their usual values. */
function withoutUnset(typed: Arguments): Arguments {
	return Object.fromEntries(Object.entries(typed).filter(([, value]) => value !== undefined));
}

/** The tabs, the preview and the buttons under it. `typed` holds the settings changed, by the names the command takes. */
function ParagraphForm(props: {
	typed: Arguments;
	onType: (typed: Arguments) => void;
	onTabs: () => void;
	onSetDefault: () => void;
}) {
	const settings = typedSettings(shownSettings, () => props.typed);
	const change = (changed: Arguments) => props.onType(withoutUnset({ ...props.typed, ...changed }));
	return (
		<div class="paragraph-dialog">
			<ParagraphTabs
				settings={settings()}
				locked={lockedSettings()}
				chosen={paragraphTab() ?? "indents"}
				onChoose={openParagraphTab}
				onChange={change}
			/>
			<ParagraphPreview settings={settings()} />
			<div class="paragraph-dialog__more">
				<button type="button" onClick={() => props.onTabs()}>
					{t("paragraph.tabs")}
				</button>
				<Show when={formatTarget() === null}>
					<button type="button" onClick={() => props.onSetDefault()}>
						{t("paragraph.set-default")}
					</button>
				</Show>
			</div>
		</div>
	);
}

/** Asks how the selected paragraphs are formatted, and stays open on a problem with it. */
export function ParagraphDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Arguments>({});
	const [isAsking, setIsAsking] = createSignal(false);
	// Turning to the other tab opens nothing anew, which would empty them.
	const isOpen = createMemo(() => paragraphTab() !== null);
	const open = () => {
		setTyped({});
		setIsAsking(false);
	};
	/** Goes on to the Tabs dialog once the paragraphs have what is typed here, unless there is a problem with it. */
	const goToTabs = async () => {
		await acceptParagraph(props.session, typed());
		if (!isOpen()) openTabsDialog();
	};
	return (
		<DefineDialog
			open={isOpen()}
			title={t("paragraph.title")}
			onOpen={open}
			onAccept={() => void acceptParagraph(props.session, typed())}
			onClose={closeParagraphDialog}
			nested={
				<SetDefaultDialog
					open={isAsking()}
					title={t("paragraph.default-title")}
					question={defaultQuestion()}
					onAccept={(scope) => void acceptDefault(props.session, typed(), scope)}
					onClose={() => setIsAsking(false)}
				/>
			}
		>
			<ParagraphForm
				typed={typed()}
				onType={setTyped}
				onTabs={() => void goToTabs()}
				onSetDefault={() => setIsAsking(true)}
			/>
		</DefineDialog>
	);
}

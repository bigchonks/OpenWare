import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, createUniqueId, Match, Switch } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import {
	closeParagraphDialog,
	openParagraphTab,
	paragraphTab,
} from "../../../model/paragraph-dialog.ts";
import { openTabsDialog } from "../../../model/tabs-dialog.ts";
import { typedSettings } from "../../../model/typed-settings.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { t } from "../../../text.ts";
import { acceptDefault, acceptParagraph, shownSettings } from "../state.ts";
import { BreaksTab } from "./breaks-tab.tsx";
import { IndentsTab } from "./indents-tab.tsx";
import { ParagraphPreview } from "./paragraph-preview.tsx";
import { SetDefaultDialog } from "./set-default-dialog.tsx";
import "./paragraph-dialog.css";

function dialogTabs() {
	return [
		{ key: "indents", label: t("paragraph.indents-tab") },
		{ key: "breaks", label: t("paragraph.breaks-tab") },
	] as const;
}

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
	const id = createUniqueId();
	const settings = typedSettings(shownSettings, () => props.typed);
	const change = (changed: Arguments) => props.onType(withoutUnset({ ...props.typed, ...changed }));
	const shown = () => paragraphTab() ?? "indents";
	return (
		<div class="paragraph-dialog">
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("paragraph.title")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={dialogTabs()}
				chosen={shown()}
				onChoose={openParagraphTab}
			/>
			<div
				id={`${id}-panel`}
				class="paragraph-dialog"
				role="tabpanel"
				aria-labelledby={`${id}-${shown()}`}
			>
				<Switch>
					<Match when={shown() === "indents"}>
						<IndentsTab settings={settings()} onChange={change} />
					</Match>
					<Match when={shown() === "breaks"}>
						<BreaksTab settings={settings()} onChange={change} />
					</Match>
				</Switch>
			</div>
			<ParagraphPreview settings={settings()} />
			<div class="paragraph-dialog__more">
				<button type="button" onClick={() => props.onTabs()}>
					{t("paragraph.tabs")}
				</button>
				<button type="button" onClick={() => props.onSetDefault()}>
					{t("paragraph.set-default")}
				</button>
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

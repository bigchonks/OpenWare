import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, createUniqueId, Match, Switch } from "solid-js";
import { openBordersTab } from "../../../model/borders-dialog.ts";
import { changedLook, type PageLook } from "../../../model/page-settings.ts";
import { ApplyToSetting } from "../../../shared/ui/apply-to-setting.tsx";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";
import {
	acceptPageDefault,
	acceptPages,
	appliedChoices,
	closePageSetup,
	defaultQuestion,
	isSettingPages,
	openPageSetupTab,
	type PageSetupSettings,
	pageSetupTab,
	shownPages,
} from "../state.ts";
import { LayoutTab } from "./layout-tab.tsx";
import { MarginsTab } from "./margins-tab.tsx";
import { PageSetupPreview } from "./page-setup-preview.tsx";
import { PaperTab } from "./paper-tab.tsx";
import "./page-setup-dialog.css";

/** The tabs, then the preview and the part of the document that they share. */
function PageSetupForm(props: {
	settings: PageSetupSettings;
	onChange: (settings: PageSetupSettings) => void;
	onBorders: () => void;
}) {
	const id = createUniqueId();
	const tab = () => pageSetupTab() ?? "margins";
	const change = (changed: Partial<PageLook>) =>
		props.onChange({
			...changedLook(props.settings, changed),
			applyTo: props.settings.applyTo,
		});
	return (
		<div class="page-setup">
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("page-setup.title")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={[
					{ key: "margins", label: t("margins.menu") },
					{ key: "paper", label: t("page-setup.paper") },
					{ key: "layout", label: t("page-setup.layout") },
				]}
				chosen={tab()}
				onChoose={openPageSetupTab}
			/>
			<div
				id={`${id}-panel`}
				class="page-setup__panel"
				role="tabpanel"
				aria-labelledby={`${id}-${tab()}`}
			>
				<Switch>
					<Match when={tab() === "margins"}>
						<MarginsTab look={props.settings} onChange={change} />
					</Match>
					<Match when={tab() === "paper"}>
						<PaperTab look={props.settings} onChange={change} />
					</Match>
					<Match when={tab() === "layout"}>
						<LayoutTab look={props.settings} onChange={change} onBorders={props.onBorders} />
					</Match>
				</Switch>
				<PageSetupPreview look={props.settings} />
				<ApplyToSetting
					choices={appliedChoices()}
					chosen={props.settings.applyTo}
					onChoose={(applyTo) => props.onChange({ ...props.settings, applyTo })}
				/>
			</div>
		</div>
	);
}

/** Asks how the pages of a part of the document are set up, and stays open on a problem with it. */
export function PageSetupDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal(shownPages({}));
	const [isAsking, setIsAsking] = createSignal(false);
	// Turning to another tab opens nothing anew, which would undo what is typed.
	const isOpen = createMemo(isSettingPages);
	const open = () => {
		setSettings(shownPages({}));
		setIsAsking(false);
	};
	/** Goes on to the Page Border tab once the pages are set up as is typed here, unless there is a problem with it. */
	const goToBorders = async () => {
		await acceptPages(props.session, settings());
		if (!isOpen()) openBordersTab("page");
	};
	return (
		<DefineDialog
			open={isOpen()}
			title={t("page-setup.title")}
			onOpen={open}
			onAccept={() => void acceptPages(props.session, settings())}
			onClose={closePageSetup}
			others={
				<button type="button" onClick={() => setIsAsking(true)}>
					{t("paragraph.set-default")}
				</button>
			}
			nested={
				<SettingDialog
					open={isAsking()}
					title={t("page-setup.default-title")}
					acceptLabel={t("button.yes")}
					cancelLabel={t("button.no")}
					onOpen={() => undefined}
					onAccept={() => void acceptPageDefault(props.session, settings())}
					onClose={() => setIsAsking(false)}
				>
					<p>{defaultQuestion()}</p>
				</SettingDialog>
			}
		>
			<PageSetupForm
				settings={settings()}
				onChange={setSettings}
				onBorders={() => void goToBorders()}
			/>
		</DefineDialog>
	);
}

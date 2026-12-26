import { createSignal, Match, Show, Switch } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { TabList } from "../../../shared/ui/tab-list.tsx";
import { t } from "../../../text.ts";
import { hasLink, type LinkSettings, linkDialog, linkShown } from "../state.ts";
import { LinkTextField } from "./link-text-field.tsx";
import { PlaceField } from "./place-field.tsx";
import { ScreenTipDialog } from "./screen-tip-dialog.tsx";
import "./insert-link-dialog.css";

const PANEL = "insert-link-panel";

/** What the settings of a tab give insert.link, or null while the tab says nowhere to lead. */
function placeArguments({ tab, address, slide, email, subject }: LinkSettings): Arguments | null {
	switch (tab) {
		case "address":
			return address.trim() === "" ? null : { address };
		case "place":
			return slide === null ? null : { slide };
		case "email":
			return email.trim() === "" ? null : { email, subject };
	}
}

interface PartProps {
	readonly settings: LinkSettings;
	readonly onType: (changed: Partial<LinkSettings>) => void;
}

/** Where the link leads, as the chosen tab asks for it. */
function TabFields(props: PartProps) {
	return (
		<Switch>
			<Match when={props.settings.tab === "address"}>
				<LinkTextField
					label={t("link.address")}
					value={props.settings.address}
					onType={(address) => props.onType({ address })}
				/>
			</Match>
			<Match when={props.settings.tab === "place"}>
				<PlaceField slide={props.settings.slide} onChoose={(slide) => props.onType({ slide })} />
			</Match>
			<Match when={props.settings.tab === "email"}>
				<LinkTextField
					label={t("link.email")}
					value={props.settings.email}
					onType={(email) => props.onType({ email })}
				/>
				<LinkTextField
					label={t("link.subject")}
					value={props.settings.subject}
					onType={(subject) => props.onType({ subject })}
				/>
			</Match>
		</Switch>
	);
}

/** The text that shows the link, and the button for its ScreenTip. */
function DisplayFields(props: PartProps & { onScreenTip: () => void }) {
	return (
		<div class="insert-link-dialog__display">
			<LinkTextField
				label={t("link.text")}
				value={props.settings.text ?? t("link.selection")}
				disabled={props.settings.text === null}
				onType={(text) => props.onType({ text })}
			/>
			<button type="button" onClick={() => props.onScreenTip()}>
				{t("link.screen-tip")}
			</button>
		</div>
	);
}

/** The buttons at the foot of the dialog, with Remove Link for a link that is there already. */
function Buttons(props: { session: Session; canAccept: boolean; onAccept: () => void }) {
	return (
		<DialogButtons>
			<Show when={hasLink()}>
				<button
					type="button"
					class="insert-link-dialog__remove"
					onClick={() => void linkDialog.run(props.session, "edit.remove-link", {})}
				>
					{t("link.remove")}
				</button>
			</Show>
			<button
				type="button"
				class="primary"
				disabled={!props.canAccept}
				onClick={() => props.onAccept()}
			>
				{t("dialog.ok")}
			</button>
			<button type="button" onClick={linkDialog.close}>
				{t("dialog.cancel")}
			</button>
		</DialogButtons>
	);
}

/** The dialog's settings, which start as those of the link that is selected. */
function Settings(props: { session: Session }) {
	const opened = linkShown();
	const [settings, setSettings] = createSignal(opened);
	const [isTipOpen, setIsTipOpen] = createSignal(false);
	const type = (changed: Partial<LinkSettings>) =>
		setSettings((before) => ({ ...before, ...changed }));
	const accept = () => {
		const [{ text, screenTip }, place] = [settings(), placeArguments(settings())];
		if (place === null) return;
		// Text left as it was keeps its formatting.
		const typed = text === null || text === opened.text ? {} : { text };
		void linkDialog.run(props.session, "insert.link", { ...place, ...typed, screenTip });
	};
	const acceptTip = (screenTip: string) => {
		type({ screenTip });
		setIsTipOpen(false);
	};
	return (
		<>
			<div class="insert-link-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
				<DisplayFields settings={settings()} onType={type} onScreenTip={() => setIsTipOpen(true)} />
				<TabList
					label={t("link.kinds")}
					tabs={[
						{ id: "address", label: t("link.web-tab") },
						{ id: "place", label: t("link.place-tab") },
						{ id: "email", label: t("link.email-tab") },
					]}
					selected={settings().tab}
					panel={PANEL}
					onSelect={(tab) => type({ tab })}
				/>
				<div
					id={PANEL}
					class="insert-link-dialog__panel"
					role="tabpanel"
					aria-labelledby={`${PANEL}-${settings().tab}`}
				>
					<TabFields settings={settings()} onType={type} />
				</div>
				<DialogProblem text={linkDialog.problem()} />
				<Buttons
					session={props.session}
					canAccept={placeArguments(settings()) !== null}
					onAccept={accept}
				/>
			</div>
			<ScreenTipDialog
				isOpen={isTipOpen()}
				text={settings().screenTip}
				onAccept={acceptTip}
				onCancel={() => setIsTipOpen(false)}
			/>
		</>
	);
}

/** Asks where the selected text or objects link to, or changes the link that they have. `onClosed` puts the focus back where it was. */
export function InsertLinkDialog(props: { session: Session; onClosed: () => void }) {
	return (
		<ModalDialog
			title={hasLink() ? t("link.edit") : t("link.insert")}
			class="insert-link-dialog"
			isOpen={linkDialog.isOpen()}
			firstField="[role='tabpanel'] :is(input, select)"
			onCancel={linkDialog.close}
			onClosed={props.onClosed}
		>
			<Settings session={props.session} />
		</ModalDialog>
	);
}

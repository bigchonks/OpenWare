import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, createUniqueId, Show } from "solid-js";
import { BoxForm, FromTextDialog } from "../features/borders-shading/index.ts";
import { PageBorderOptions, PageBorderTab } from "../features/page-borders/index.ts";
import { acceptTabs } from "../model/accept-tabs.ts";
import {
	type BordersTab,
	bordersTab,
	closeBordersDialog,
	openBordersTab,
	openedBordersScope,
} from "../model/borders-dialog.ts";
import type { Arguments } from "../model/command.ts";
import { hasNoBox } from "../model/format-box.ts";
import { formatTarget, giveTarget } from "../model/format-target.ts";
import { DefineDialog } from "../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../shared/ui/dialog-tabs.tsx";
import { t } from "../text.ts";
import "./borders-dialog.css";

/** What is typed in the tabs for text and in the one for pages, by the names that their commands take. */
interface TypedBorders {
	readonly box: Arguments;
	readonly page: Arguments;
}

const NOTHING: TypedBorders = { box: {}, page: {} };

/** The tabs, of which a selected object leaves only the one for pages, and a style all but that. */
function borderTabs() {
	const isOfStyle = formatTarget() !== null;
	const isOff = !isOfStyle && hasNoBox();
	return [
		{ key: "borders", label: t("borders.borders"), disabled: isOff },
		{ key: "page", label: t("page-borders.tab"), disabled: isOfStyle },
		{ key: "shading", label: t("shading.shading"), disabled: isOff },
	] as const;
}

/** What the tabs and the dialogs of their options share. */
interface PartProps {
	readonly typed: TypedBorders;
	readonly onType: (part: keyof TypedBorders, typed: Arguments) => void;
}

/** The dialogs for where borders stand, of which the one for `open` shows. */
function BorderOptions(
	props: PartProps & { open: keyof TypedBorders | null; onClose: () => void },
) {
	return (
		<>
			<FromTextDialog
				open={props.open === "box"}
				typed={props.typed.box}
				onType={(typed) => props.onType("box", typed)}
				onClose={props.onClose}
			/>
			<PageBorderOptions
				open={props.open === "page"}
				typed={props.typed.page}
				onType={(typed) => props.onType("page", typed)}
				onClose={props.onClose}
			/>
		</>
	);
}

/** The settings of the tab that shows. */
function TabSettings(
	props: PartProps & { tab: BordersTab; onOptions: (part: keyof TypedBorders) => void },
) {
	/** The tab for text that shows, or null while the one for pages does. */
	const boxTab = () => (props.tab === "page" ? null : props.tab);
	return (
		<Show
			when={boxTab()}
			fallback={
				<PageBorderTab
					typed={props.typed.page}
					onType={(typed) => props.onType("page", typed)}
					onOptions={() => props.onOptions("page")}
				/>
			}
		>
			{(tab) => (
				<BoxForm
					tab={tab()}
					typed={props.typed.box}
					onType={(typed) => props.onType("box", typed)}
					onOptions={() => props.onOptions("box")}
				/>
			)}
		</Show>
	);
}

/** Asks which borders and shading what is selected gets and which border the pages get, and stays open on a problem with them. */
export function BordersDialog(props: { session: HeadlessSession }) {
	const id = createUniqueId();
	const [typed, setTyped] = createSignal(NOTHING);
	/** What options are asked for in a dialog of their own, or null. */
	const [spacing, setSpacing] = createSignal<keyof TypedBorders | null>(null);
	const type = (part: keyof TypedBorders, changed: Arguments) =>
		setTyped((before) => ({ ...before, [part]: changed }));
	// Turning to another tab opens nothing anew, which would empty them.
	const isOpen = createMemo(() => bordersTab() !== null);
	const shown = () => bordersTab() ?? "borders";
	const accept = () => {
		const { box, page } = typed();
		const target = formatTarget();
		if (target !== null) {
			giveTarget(target, "borders", box, closeBordersDialog);
			return;
		}
		const commands = [
			["format.borders-shading", box] as const,
			["design.page-borders", page] as const,
		];
		void acceptTabs(props.session, commands, closeBordersDialog);
	};
	const open = () => {
		const applyTo = openedBordersScope();
		setTyped(applyTo === undefined ? NOTHING : { ...NOTHING, box: { applyTo } });
		setSpacing(null);
	};
	return (
		<DefineDialog
			open={isOpen()}
			title={t("borders.title")}
			onOpen={open}
			onAccept={accept}
			onClose={closeBordersDialog}
			nested={
				<BorderOptions
					open={spacing()}
					typed={typed()}
					onType={type}
					onClose={() => setSpacing(null)}
				/>
			}
		>
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("borders.title")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={borderTabs()}
				chosen={shown()}
				onChoose={openBordersTab}
			/>
			<div
				id={`${id}-panel`}
				class="borders-dialog"
				role="tabpanel"
				aria-labelledby={`${id}-${shown()}`}
			>
				<TabSettings tab={shown()} typed={typed()} onType={type} onOptions={setSpacing} />
			</div>
		</DefineDialog>
	);
}

import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, on, Show } from "solid-js";
import { problem } from "../../../model/document.ts";
import { canChangeStyle, openStyleDialog } from "../../../model/style-dialogs.ts";
import { SideDialog } from "../../../shared/ui/side-dialog.tsx";
import { StyleBox } from "../../../shared/ui/style-box.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	applyCalls,
	applyNamed,
	isApplying,
	nameShown,
	openStylesPane,
	setIsApplying,
} from "../state.ts";
import "./apply-styles-dialog.css";

/** The dialog's buttons. */
function ApplyButtons(props: {
	/** The name of the style, which there may be none with. */
	name: string;
	/** Whether the style is the one that the cursor is in. */
	isAgain: boolean;
	isOff: boolean;
	onApply: () => void;
	onStyles: () => void;
	onClose: () => void;
}) {
	return (
		<div class="apply-styles-dialog__buttons">
			<button type="button" class="primary" disabled={props.isOff} onClick={() => props.onApply()}>
				{props.isAgain ? t("styles-pane.reapply") : t("styles-pane.apply")}
			</button>
			<button
				type="button"
				disabled={!canChangeStyle(props.name)}
				onClick={() => openStyleDialog({ kind: "modify", style: props.name })}
			>
				{t("styles-pane.modify")}
			</button>
			<button type="button" onClick={() => props.onStyles()}>
				{t("styles.styles")}
			</button>
			<button type="button" onClick={() => props.onClose()}>
				{t("styles-pane.close")}
			</button>
		</div>
	);
}

/** Applies the style with the name typed, staying open beside the document while the user edits it. */
export function ApplyStylesDialog(props: {
	session: HeadlessSession;
	state: { readonly styleBox: string; readonly disabled: readonly string[] };
}) {
	const [name, setName] = createSignal("");
	const [completes, setCompletes] = createSignal(true);
	/** Changes to have a new box, without what was typed into the one before. */
	const [round, setRound] = createSignal({});
	let input: HTMLInputElement | undefined;
	const follow = (style: string) => {
		setName(style);
		setRound({});
	};
	createEffect(on(() => props.state.styleBox, follow));
	// A box that is closed forgets what was typed, so that the next one opens with the cursor's style.
	createEffect(on(isApplying, (isOpen) => isOpen || follow(props.state.styleBox)));
	const isOff = () => props.state.disabled.includes("style.apply");
	const apply = async () => {
		if (isOff() || name().trim() === "") return;
		if (await applyNamed(props.session, name())) follow(props.state.styleBox);
	};
	const applyTyped = async (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.isComposing) return;
		event.preventDefault();
		await apply();
		input?.focus();
	};
	return (
		<SideDialog
			title={t("styles-pane.apply-styles")}
			calls={applyCalls()}
			isOpen={isApplying()}
			onShow={() => input?.focus()}
			onClose={() => setIsApplying(false)}
		>
			<div class="field" role="none" onKeyDown={(event) => void applyTyped(event)}>
				<span aria-hidden="true">{t("styles-pane.style-name")}</span>
				<Show when={round()} keyed>
					<StyleBox
						label={t("styles-pane.style-name")}
						value={name()}
						shown={nameShown(name())}
						disabled={isOff()}
						isInDialog={true}
						completes={completes()}
						onReady={(box) => {
							input = box;
						}}
						onChoose={setName}
					/>
				</Show>
			</div>
			<TickBox
				label={t("styles-pane.autocomplete")}
				checked={completes()}
				onChange={setCompletes}
			/>
			<Show when={isApplying() && problem()}>
				{(message) => (
					<p role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
			<ApplyButtons
				name={name()}
				isAgain={name() === props.state.styleBox}
				isOff={isOff() || name().trim() === ""}
				onApply={() => void apply()}
				onStyles={() => openStylesPane(props.session)}
				onClose={() => setIsApplying(false)}
			/>
		</SideDialog>
	);
}

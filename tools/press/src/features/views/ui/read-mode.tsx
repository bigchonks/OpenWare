import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { ChevronLeft, ChevronRight, X } from "lucide-solid";
import { createEffect, createMemo, type JSX, on, Show } from "solid-js";
import { documentName } from "../../../model/document.ts";
import { readingSettings } from "../../../model/view.ts";
import { pressedKeys } from "../../../shared/pressed-keys.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import { screenKey } from "../logic/screen-key.ts";
import {
	closeReading,
	onlyPage,
	readingMenu,
	readingState,
	readScreenBeside,
	screenActions,
} from "../state.ts";
import "./read-mode.css";

/** Read Mode's own toolbar: the file's name, how the text is shown, and Close. */
function ReadingToolbar(props: { session: HeadlessSession }) {
	const close = { label: t("views.close"), shortcuts: ["Escape"] };
	return (
		<div role="toolbar" aria-label={t("views.toolbar")} class="read-mode__toolbar">
			<p class="read-mode__name">{documentName()}</p>
			<MenuButton label={t("menu.view")} actions={readingMenu(props.session)} />
			<IconButton
				name={t("views.close")}
				action={{ ...close, run: () => closeReading(props.session) }}
				icon={X}
			/>
		</div>
	);
}

/** Which screen shows, and whether the document ends on it. */
function ScreenNote() {
	const reading = createMemo(readingState);
	return (
		<Show when={reading()}>
			{(now) => (
				<p class="read-mode__note" aria-live="polite">
					{t("views.screen", { screen: now().screen, count: now().screens })}
					<Show when={now().screen === now().screens}>
						<span class="read-mode__end">{t("views.end")}</span>
					</Show>
				</p>
			)}
		</Show>
	);
}

/** The document laid out in screens to read, in place of the menus, the toolbars and the workspace. Its children draw the text. */
export function ReadMode(props: { session: HeadlessSession; children: JSX.Element }) {
	const arrows = createMemo(() => screenActions(props.session));
	let region: HTMLElement | undefined;
	const showTop = () => region?.querySelector("[role='textbox']")?.scrollTo(0, 0);
	createEffect(on(onlyPage, showTop, { defer: true }));
	const close = (event: KeyboardEvent) => {
		event.preventDefault();
		event.stopPropagation();
		closeReading(props.session);
	};
	/** Takes the keys of Read Mode pressed in the text, before the document moves its cursor with them. */
	const onTextKey = (event: KeyboardEvent) => {
		const { target } = event;
		if (!(target instanceof Element) || target.getAttribute("role") !== "textbox") return;
		const to = screenKey(pressedKeys(event));
		if (event.key === "Escape") close(event);
		if (to === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		void readScreenBeside(props.session, to);
	};
	/** Closes on Escape elsewhere, but for one that an open menu takes. */
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape" && !event.defaultPrevented) close(event);
	};
	return (
		<section
			ref={region}
			class="read-mode"
			classList={{
				"read-mode--column": readingSettings().layout === "column",
				"read-mode--inverse": readingSettings().pageColour === "inverse",
			}}
			aria-label={t("views.read-mode")}
			on:keydown={{ handleEvent: onTextKey, capture: true }}
			onKeyDown={onKeyDown}
		>
			<ReadingToolbar session={props.session} />
			<div class="read-mode__screen">
				<IconButton name={arrows().previous.label} action={arrows().previous} icon={ChevronLeft} />
				<div class="read-mode__text">{props.children}</div>
				<IconButton name={arrows().next.label} action={arrows().next} icon={ChevronRight} />
			</div>
			<ScreenNote />
		</section>
	);
}

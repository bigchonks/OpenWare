import type { ToastKind } from "@openware/tool-sdk";
import { type Component, createEffect, For, onCleanup, Show, untrack } from "solid-js";
import { Portal } from "solid-js/web";
import { type Toast, toastState } from "../services/toasts.ts";
import { AppTile } from "./app-tile.tsx";
import { focusContent } from "./focus.ts";
import { AlertIcon, CheckIcon, CloseIcon, type IconProps, InfoIcon } from "./icons.tsx";
import { dialogToastLayer } from "./modal-host.tsx";

const ICONS: Record<ToastKind, Component<IconProps>> = {
	info: InfoIcon,
	success: CheckIcon,
	error: AlertIcon,
};

/** Focus in a toast that leaves moves to the next toast, else to the dialog or the page content. */
function moveFocusFrom(item: HTMLElement): void {
	const siblings = [...(item.parentElement?.children ?? [])];
	const index = siblings.indexOf(item);
	const stays = (other: Element) => !other.hasAttribute("data-leaving");
	const next = siblings.slice(index + 1).find(stays) ?? siblings.slice(0, index).findLast(stays);
	const target =
		next?.querySelector<HTMLElement>(".toast__close") ??
		item.closest("dialog")?.querySelector<HTMLElement>("[data-autofocus]");
	if (target === undefined || target === null) focusContent();
	else target.focus();
}

/**
 * `settled` toasts were already on screen before the list moved, so they skip the enter motion.
 * An app's toast shows the app's tile and name, which only the shell draws; the shell's own toasts
 * name no sender.
 */
function ToastItem(props: { toast: Toast; settled: boolean }) {
	const toast = props.toast;
	const sender = toast.source.from === "app" ? toast.source : undefined;
	const Icon = ICONS[toast.kind] ?? InfoIcon;
	const leaving = () => toastState.isLeaving(toast.id);
	let item: HTMLDivElement | undefined;
	// Leaving makes the toast inert, so focus inside it moves on first instead of dropping to the page.
	const dismiss = () => {
		if (item?.contains(document.activeElement) === true) moveFocusFrom(item);
		toastState.dismiss(toast.id);
	};
	return (
		<div
			ref={item}
			class="toast"
			data-kind={toast.kind}
			data-settled={props.settled ? "" : undefined}
			data-leaving={leaving() ? "" : undefined}
			aria-hidden={leaving() ? "true" : undefined}
			inert={leaving() ? true : undefined}
			role={toast.kind === "error" ? "alert" : "status"}
		>
			<Icon size={18} class="toast__icon" />
			<div class="toast__body">
				<Show when={sender}>
					{(app) => (
						<span class="toast__source">
							<AppTile name={app().name} project={app().project} size="small" />
							{app().name}
						</span>
					)}
				</Show>
				<span class="toast__message">{toast.message}</span>
			</div>
			<Show when={toast.action}>
				{(action) => (
					<button
						type="button"
						class="button button--small button--secondary toast__action"
						onClick={() => {
							action().run();
							dismiss();
						}}
					>
						{action().label}
					</button>
				)}
			</Show>
			<button
				type="button"
				class="button button--quiet button--icon button--small toast__close"
				aria-label="Dismiss"
				title="Dismiss"
				onClick={dismiss}
			>
				<CloseIcon />
			</button>
		</div>
	);
}

/** The toast list. Hovering or focusing it stops the countdown. */
function ToastList() {
	const settled = new Set(untrack(toastState.toasts).map((toast) => toast.id));
	let hovered = false;
	let focused = false;
	const update = () => (hovered || focused ? toastState.pause() : toastState.resume());
	const reset = () => {
		hovered = false;
		focused = false;
		update();
	};

	createEffect(() => {
		if (toastState.toasts().length === 0) reset();
	});
	onCleanup(reset);

	return (
		<section
			class="toasts"
			aria-label="Notifications"
			aria-live="polite"
			onMouseEnter={() => {
				hovered = true;
				update();
			}}
			onMouseLeave={() => {
				hovered = false;
				update();
			}}
			onFocusIn={() => {
				focused = true;
				update();
			}}
			onFocusOut={(event) => {
				const next = event.relatedTarget;
				focused = next instanceof Node && event.currentTarget.contains(next);
				update();
			}}
		>
			<For each={toastState.toasts()}>
				{(toast) => <ToastItem toast={toast} settled={settled.has(toast.id)} />}
			</For>
		</section>
	);
}

/**
 * Toasts sit above everything at the bottom right. While a dialog is open they move into it, so
 * they stay above its backdrop, usable and announced.
 */
export function ToastRegion() {
	return (
		<Show when={dialogToastLayer()} keyed fallback={<ToastList />}>
			{(layer) => (
				<Portal mount={layer}>
					<ToastList />
				</Portal>
			)}
		</Show>
	);
}

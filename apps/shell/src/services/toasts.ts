import type { ToastKind } from "@suite/tool-sdk";
import { createRoot, createSignal } from "solid-js";

export interface ToastAction {
	label: string;
	run: () => void;
}

export interface Toast {
	id: number;
	source: string;
	message: string;
	kind: ToastKind;
	action?: ToastAction | undefined;
}

export const TOAST_DURATION_MS = 5000;
export const TOAST_EXIT_MS = 200;
const MAX_VISIBLE = 4;

interface Countdown {
	remaining: number;
	startedAt: number;
	timer?: ReturnType<typeof setTimeout> | undefined;
}

/**
 * Notifications from the shell and from apps. Errors stay until dismissed; the others, including
 * toasts with an action, leave after five seconds, and the countdown stops while the user hovers or
 * focuses the toasts. When too many arrive, the oldest toasts that are not errors make room first.
 */
export function createToasts() {
	const [toasts, setToasts] = createSignal<Toast[]>([]);
	const [leaving, setLeaving] = createSignal<ReadonlySet<number>>(new Set());
	const countdowns = new Map<number, Countdown>();
	let nextId = 1;
	let paused = false;

	function stopCountdown(id: number): void {
		clearTimeout(countdowns.get(id)?.timer);
		countdowns.delete(id);
	}

	function forget(id: number): void {
		stopCountdown(id);
		setLeaving((ids) => new Set([...ids].filter((known) => known !== id)));
	}

	function remove(id: number): void {
		forget(id);
		setToasts((current) => current.filter((toast) => toast.id !== id));
	}

	function dismiss(id: number): void {
		if (leaving().has(id) || !toasts().some((toast) => toast.id === id)) return;
		stopCountdown(id);
		setLeaving((ids) => new Set(ids).add(id));
		setTimeout(() => remove(id), TOAST_EXIT_MS);
	}

	/**
	 * Keeps at most four toasts. The oldest toast that is leaving or not an error goes first, so an
	 * error is dropped only when every toast is an error.
	 */
	function trim(visible: Toast[]): Toast[] {
		while (visible.length > MAX_VISIBLE) {
			const index = visible.findIndex((toast) => leaving().has(toast.id) || toast.kind !== "error");
			const [dropped] = visible.splice(index === -1 ? 0 : index, 1);
			if (dropped !== undefined) forget(dropped.id);
		}
		return visible;
	}

	function run(id: number, countdown: Countdown): void {
		countdown.startedAt = Date.now();
		countdown.timer = setTimeout(() => dismiss(id), countdown.remaining);
	}

	return {
		toasts,
		dismiss,
		/** True while a dismissed toast plays its exit motion, just before it is removed. */
		isLeaving: (id: number) => leaving().has(id),
		show(source: string, message: string, kind: ToastKind = "info", action?: ToastAction): number {
			const id = nextId++;
			const visible = trim([...toasts(), { id, source, message, kind, action }]);
			setToasts(visible);
			if (kind !== "error" && visible.some((toast) => toast.id === id)) {
				const countdown: Countdown = { remaining: TOAST_DURATION_MS, startedAt: 0 };
				countdowns.set(id, countdown);
				if (!paused) run(id, countdown);
			}
			return id;
		},
		/** Stops every countdown, for example while the pointer is over the toasts. */
		pause(): void {
			if (paused) return;
			paused = true;
			const now = Date.now();
			for (const countdown of countdowns.values()) {
				if (countdown.timer === undefined) continue;
				clearTimeout(countdown.timer);
				countdown.timer = undefined;
				countdown.remaining = Math.max(0, countdown.remaining - (now - countdown.startedAt));
			}
		},
		resume(): void {
			if (!paused) return;
			paused = false;
			for (const [id, countdown] of countdowns) run(id, countdown);
		},
	};
}

export const toastState = createRoot(() => createToasts());

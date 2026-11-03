import type { ToastKind } from "@suite/tool-sdk";
import { createRoot, createSignal } from "solid-js";

export interface Toast {
	id: number;
	source: string;
	message: string;
	kind: ToastKind;
}

const DURATION_MS = 5000;
const MAX_VISIBLE = 4;

export const toastState = createRoot(() => {
	const [toasts, setToasts] = createSignal<Toast[]>([]);
	let nextId = 1;

	function dismiss(id: number): void {
		setToasts((current) => current.filter((toast) => toast.id !== id));
	}

	return {
		toasts,
		dismiss,
		show(source: string, message: string, kind: ToastKind = "info"): void {
			const toast = { id: nextId++, source, message, kind };
			setToasts((current) => [...current, toast].slice(-MAX_VISIBLE));
			setTimeout(() => dismiss(toast.id), DURATION_MS);
		},
	};
});

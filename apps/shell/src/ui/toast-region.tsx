import { For } from "solid-js";
import { toastState } from "../services/toasts.ts";

export function ToastRegion() {
	return (
		<section class="toasts" aria-label="Notifications" aria-live="polite">
			<For each={toastState.toasts()}>
				{(toast) => (
					<div
						class="toast"
						data-kind={toast.kind}
						role={toast.kind === "error" ? "alert" : "status"}
					>
						<span class="toast__source">{toast.source}</span>
						<span class="toast__message">{toast.message}</span>
						<button type="button" class="toast__close" onClick={() => toastState.dismiss(toast.id)}>
							<span class="visually-hidden">Dismiss</span>
							<span aria-hidden="true">×</span>
						</button>
					</div>
				)}
			</For>
		</section>
	);
}

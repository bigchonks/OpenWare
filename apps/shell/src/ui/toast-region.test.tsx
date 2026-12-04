import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modalState } from "../services/modal.ts";
import { appSource, SHELL } from "../services/source.ts";
import { TOAST_DURATION_MS, TOAST_EXIT_MS, toastState } from "../services/toasts.ts";
import { ModalHost } from "./modal-host.tsx";
import { ToastRegion } from "./toast-region.tsx";

const EXAMPLE = appSource({ name: "Example", project: "example" });

describe("toast region", () => {
	let dispose = () => {};
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		for (const toast of toastState.toasts()) toastState.dismiss(toast.id);
		vi.advanceTimersByTime(TOAST_EXIT_MS);
		dispose();
		document.body.replaceChildren();
		vi.useRealTimers();
	});

	function mount(): HTMLElement {
		const root = document.createElement("div");
		document.body.append(root);
		dispose = render(() => <ToastRegion />, root);
		return root;
	}

	const region = (root: ParentNode) => root.querySelector<HTMLElement>("section.toasts");
	const messages = (root: ParentNode) =>
		[...root.querySelectorAll(".toast__message")].map((message) => message.textContent);

	it("keeps the source and message inside the status, and errors as alerts", () => {
		const root = mount();
		toastState.show(EXAMPLE, "Inspected 1 file", "success");
		toastState.show(EXAMPLE, "Could not save", "error");
		const [status, alert] = root.querySelectorAll(".toast");
		expect(status?.getAttribute("role")).toBe("status");
		expect(status?.textContent).toContain("Example");
		expect(status?.textContent).toContain("Inspected 1 file");
		expect(alert?.getAttribute("role")).toBe("alert");
	});

	it("names an app beside its tile, and leaves the shell's own toasts without a sender", () => {
		const root = mount();
		toastState.show(
			appSource({ name: "Openware", project: "impostor" }),
			"Session expired",
			"error",
		);
		toastState.show(SHELL, "Could not open notes.txt.", "error");
		const [fromApp, fromShell] = root.querySelectorAll(".toast");
		expect(fromApp?.querySelector(".toast__source .app-tile")).not.toBeNull();
		expect(fromApp?.querySelector(".toast__source")?.textContent).toContain("Openware");
		expect(fromShell?.querySelector(".toast__source")).toBeNull();
		expect(fromShell?.querySelector(".app-tile")).toBeNull();
	});

	it("runs the action and dismisses the toast", () => {
		const root = mount();
		const run = vi.fn();
		const id = toastState.show(EXAMPLE, "Saved notes.txt", "success", {
			action: { label: "Open in another app", run },
		});
		const button = [...root.querySelectorAll("button")].find(
			(candidate) => candidate.textContent === "Open in another app",
		);
		button?.click();
		expect(run).toHaveBeenCalledOnce();
		expect(toastState.isLeaving(id)).toBe(true);
	});

	it("keeps toasts while the pointer is over them", () => {
		const root = mount();
		toastState.show(EXAMPLE, "Saved", "success");
		region(root)?.dispatchEvent(new MouseEvent("mouseenter"));
		vi.advanceTimersByTime(TOAST_DURATION_MS + 1000);
		expect(messages(root)).toEqual(["Saved"]);
		region(root)?.dispatchEvent(new MouseEvent("mouseleave"));
		vi.advanceTimersByTime(TOAST_DURATION_MS + TOAST_EXIT_MS);
		expect(messages(root)).toEqual([]);
	});

	it("keeps toasts while focus is inside them", () => {
		const root = mount();
		toastState.show(EXAMPLE, "Saved", "success");
		const close = root.querySelector("button");
		close?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
		vi.advanceTimersByTime(TOAST_DURATION_MS + 1000);
		expect(messages(root)).toEqual(["Saved"]);
		close?.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
		vi.advanceTimersByTime(TOAST_DURATION_MS + TOAST_EXIT_MS);
		expect(messages(root)).toEqual([]);
	});

	it("moves focus to the next toast, then to the page content, as toasts are dismissed", () => {
		const root = mount();
		const main = document.createElement("main");
		main.id = "content";
		document.body.append(main);
		toastState.show(EXAMPLE, "First", "success");
		toastState.show(EXAMPLE, "Second", "success");
		const [first, second] = root.querySelectorAll<HTMLButtonElement>(".toast__close");
		first?.focus();
		first?.click();
		expect(document.activeElement).toBe(second);
		second?.click();
		expect(document.activeElement).toBe(main);
	});

	it("returns focus to the control that opened a dialog, or to the content when it is gone", async () => {
		Object.assign(HTMLDialogElement.prototype, {
			showModal(this: HTMLDialogElement) {
				this.open = true;
			},
			close(this: HTMLDialogElement) {
				this.open = false;
			},
		});
		const root = document.createElement("div");
		const main = document.createElement("main");
		main.id = "content";
		const opener = document.createElement("button");
		main.append(opener);
		document.body.append(root, main);
		dispose = render(() => <ModalHost />, root);
		const confirm = { title: "Clear history?", message: "This cannot be undone." };

		opener.focus();
		modalState.open({ kind: "confirm", source: EXAMPLE, request: confirm });
		expect(document.activeElement?.textContent).toBe("OK");
		modalState.close(true);
		await Promise.resolve();
		expect(document.activeElement).toBe(opener);

		modalState.open({ kind: "confirm", source: EXAMPLE, request: confirm });
		opener.remove();
		modalState.close(true);
		await Promise.resolve();
		expect(document.activeElement).toBe(main);
	});

	it("moves into an open dialog and back when it closes", () => {
		// jsdom has no modal dialogs; these stand in for the browser's.
		Object.assign(HTMLDialogElement.prototype, {
			showModal(this: HTMLDialogElement) {
				this.open = true;
			},
			close(this: HTMLDialogElement) {
				this.open = false;
			},
		});
		const root = document.createElement("div");
		document.body.append(root);
		dispose = render(
			() => (
				<>
					<ToastRegion />
					<ModalHost />
				</>
			),
			root,
		);
		toastState.show(EXAMPLE, "Saved", "success");
		modalState.open({
			kind: "confirm",
			source: EXAMPLE,
			request: { title: "Clear history?", message: "This cannot be undone." },
		});
		const dialog = root.querySelector("dialog");
		expect(dialog && messages(dialog)).toEqual(["Saved"]);
		expect(root.querySelector(".toast")?.hasAttribute("data-settled")).toBe(true);
		modalState.close(false);
		expect(dialog && messages(dialog)).toEqual([]);
		expect(messages(root)).toEqual(["Saved"]);
	});
});

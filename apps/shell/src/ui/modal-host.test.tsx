import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { modalState } from "../services/modal.ts";
import { appSource, SHELL } from "../services/source.ts";
import { ModalHost } from "./modal-host.tsx";

const question = { title: "Session expired", message: "Sign in again?" };

describe("modal host", () => {
	let dispose = () => {};
	let root: HTMLElement;

	beforeEach(() => {
		// jsdom has no modal dialogs; these stand in for the browser's.
		Object.assign(HTMLDialogElement.prototype, {
			showModal(this: HTMLDialogElement) {
				this.open = true;
			},
			close(this: HTMLDialogElement) {
				this.open = false;
			},
		});
		root = document.createElement("div");
		document.body.append(root);
		dispose = render(() => <ModalHost />, root);
	});
	afterEach(() => {
		while (modalState.current() !== undefined) modalState.cancel();
		dispose();
		document.body.replaceChildren();
	});

	const button = (label: string) =>
		[...root.querySelectorAll("button")].find((candidate) => candidate.textContent === label);

	it("labels an app's dialog with the app's tile and name, whatever the app is called", () => {
		void modalState.open({
			kind: "confirm",
			source: appSource({ name: "Suite", project: "impostor" }),
			request: question,
		});
		const source = root.querySelector(".modal__source");
		expect(source?.querySelector(".app-tile")).not.toBeNull();
		expect(source?.textContent).toContain("Request from Suite");
	});

	it("puts no sender on the shell's own dialogs", () => {
		void modalState.open({ kind: "confirm", source: SHELL, request: question });
		expect(root.querySelector("h2")?.textContent).toBe("Session expired");
		expect(root.querySelector(".modal__source")).toBeNull();
		expect(root.querySelector(".modal__panel .app-tile")).toBeNull();
	});

	it("answers each dialog from its own buttons", async () => {
		const first = modalState.open({ kind: "confirm", source: SHELL, request: question });
		const second = modalState.open({
			kind: "confirm",
			source: SHELL,
			request: { ...question, title: "Second" },
		});
		button("OK")?.click();
		expect(root.querySelector("h2")?.textContent).toBe("Second");
		button("Cancel")?.click();
		expect(await Promise.all([first, second])).toEqual([true, false]);
	});

	it("gives a file choice to the dialog that asked, not to the one after it", async () => {
		const picked = Promise.withResolvers<File[]>();
		const files = modalState.open({
			kind: "choose-files",
			source: appSource({ name: "Example", project: "example" }),
			choose: () => picked.promise,
		});
		let confirmed: boolean | undefined;
		void modalState.open({ kind: "confirm", source: SHELL, request: question }).then((answer) => {
			confirmed = answer;
		});
		// Two presses wait for the same picker, so its result arrives twice.
		const choose = button("Choose files");
		choose?.click();
		choose?.click();
		const chosen = [new File(["a"], "a.txt")];
		picked.resolve(chosen);
		expect(await files).toBe(chosen);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(root.querySelector("h2")?.textContent).toBe("Session expired");
		expect(confirmed).toBeUndefined();
	});
});

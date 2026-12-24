import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account } from "../services/account.ts";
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
			source: appSource({ name: "Openware", project: "impostor" }),
			request: question,
		});
		const source = root.querySelector(".modal__source");
		expect(source?.querySelector(".app-tile")).not.toBeNull();
		expect(source?.textContent).toContain("Request from Openware");
	});

	it("lists cloud files without an account line on the website, whose header has the account", () => {
		const source = appSource({ name: "Viewer", project: "viewer" });
		const file = { id: "f1", name: "a.pdf", type: "application/pdf", size: 3, modifiedAt: 1 };
		void modalState.open({ kind: "choose-cloud", source, files: [file] });
		expect(button("a.pdf")).toBeDefined();
		expect(root.querySelector(".cloud-account")).toBeNull();
		expect(button("Sign out")).toBeUndefined();
	});

	it("shows the sign-in panel on the view asked for, named by its title", async () => {
		const methods = { email: true, google: false };
		vi.stubGlobal("fetch", async () => Response.json({ user: null, methods }));
		await account.refresh();
		vi.unstubAllGlobals();
		const answer = modalState.open({ kind: "sign-in", view: "sign-up" });
		const dialog = root.querySelector("dialog");
		expect(dialog?.dataset.kind).toBe("sign-in");
		expect(document.getElementById("modal-title")?.textContent).toBe("Create your account");
		expect(document.getElementById("modal-message")).not.toBeNull();
		expect(document.activeElement?.id).toBe("display-name");
		root.querySelector<HTMLButtonElement>(".modal__close")?.click();
		expect(await answer).toBe(false);
	});

	it("lists the apps installed on the computer that a file can go to, and answers with the one chosen", async () => {
		const answer = modalState.open({
			kind: "choose-app",
			file: "mix.wav",
			apps: [
				{ id: "audio-native", name: "Audio editor (desktop)", project: "audio", installed: true },
				{ id: "player", name: "Player", project: "player", installed: true },
			],
		});
		const text = root.querySelector("dialog")?.textContent ?? "";
		expect(text).toContain("Choose an app to open mix.wav. It opens in that app's own window.");
		expect(text).not.toContain("stays in this browser");
		const choices = [...root.querySelectorAll(".app-choice")];
		expect(choices.map((choice) => choice.querySelector(".app-tile") !== null)).toEqual([
			true,
			true,
		]);
		expect(choices[0]?.querySelector(".app-choice__description")?.textContent).toBe(
			"Installed on this computer.",
		);
		button("Player")?.click();
		expect(await answer).toBe("player");
	});

	it("speaks of files when several go to another app, here or on the computer", () => {
		const several = { kind: "choose-app" as const, file: "3 files", several: true };
		void modalState.open({
			...several,
			apps: [{ id: "player", name: "Player", project: "player", installed: true }],
		});
		expect(root.querySelector("dialog")?.textContent).toContain(
			"Choose an app to open 3 files. They open in that app's own window.",
		);
		modalState.cancel();
		void modalState.open({ ...several, apps: [] });
		expect(root.querySelector("dialog")?.textContent).toContain(
			"Choose an app to open 3 files. The files stay in this browser.",
		);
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

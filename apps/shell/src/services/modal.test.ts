import { afterEach, describe, expect, it } from "vitest";
import { type ModalOwner, type ModalRequest, modalState } from "./modal.ts";
import { appSource, SHELL, type Source } from "./source.ts";

const EXAMPLE = appSource({ name: "Example", project: "example" });

type Confirm = Extract<ModalRequest, { kind: "confirm" }>;

const confirm = (title: string, source: Source = EXAMPLE): Confirm => ({
	kind: "confirm",
	source,
	request: { title, message: "Sure?" },
});
const title = () => {
	const current = modalState.current();
	return current?.kind === "confirm" ? current.request.title : current?.kind;
};

describe("modal requests", () => {
	afterEach(() => {
		while (modalState.current() !== undefined) modalState.cancel();
	});

	it("wait in order and get the answer given while they were on screen", async () => {
		const first = modalState.open(confirm("First"));
		const second = modalState.open(confirm("Second"));
		expect(title()).toBe("First");
		modalState.close(true);
		expect(title()).toBe("Second");
		modalState.close(false);
		expect(await Promise.all([first, second])).toEqual([true, false]);
		expect(modalState.current()).toBeUndefined();
	});

	it("stay on screen through Escape once held, until their own control answers", async () => {
		const signIn: ModalRequest = { kind: "sign-in", view: "sign-up" };
		const answer = modalState.open(signIn);
		modalState.hold(signIn);
		modalState.dismiss();
		expect(modalState.current()).toBe(signIn);
		modalState.close(true, signIn);
		expect(await answer).toBe(true);

		const next = modalState.open({ kind: "sign-in", view: "sign-in" });
		modalState.dismiss();
		expect(await next).toBe(false);
	});

	it("drop an answer meant for a request that is no longer on screen", async () => {
		const picker: ModalRequest = { kind: "choose-files", source: EXAMPLE, choose: async () => [] };
		const files = modalState.open(picker);
		const next = confirm("Delete everything?");
		let answered: boolean | undefined;
		void modalState.open(next).then((answer) => {
			answered = answer;
		});
		const chosen = [new File(["a"], "a.txt")];
		modalState.close(chosen, picker);
		modalState.close(chosen, picker);
		expect(await files).toBe(chosen);
		await Promise.resolve();
		expect(title()).toBe("Delete everything?");
		expect(answered).toBeUndefined();
	});

	it("cancel with the answer of each kind: no, no files, nothing chosen", async () => {
		const asked = modalState.open(confirm("First"));
		const files = modalState.open({
			kind: "choose-files",
			source: EXAMPLE,
			choose: async () => [],
		});
		const cloud = modalState.open({ kind: "choose-cloud", source: EXAMPLE, files: [] });
		const app = modalState.open({ kind: "choose-app", file: "a.txt", apps: [] });
		for (let closed = 0; closed < 4; closed += 1) modalState.cancel();
		expect(await Promise.all([asked, files, cloud, app])).toEqual([false, [], null, null]);
	});

	it("cancel only the request it is given, and only while that one is on screen", async () => {
		const first = confirm("First");
		const second = confirm("Second");
		void modalState.open(first);
		void modalState.open(second);
		modalState.cancel(second);
		expect(title()).toBe("First");
		modalState.cancel(first);
		expect(title()).toBe("Second");
	});

	it("leave with the app session that asked, shown or waiting, and the others stay", async () => {
		const gone: ModalOwner = {};
		const open: ModalOwner = {};
		const shown = modalState.open(confirm("Gone, shown"), gone);
		const shell = modalState.open(confirm("Delete file", SHELL));
		const waiting = modalState.open({ kind: "choose-cloud", source: EXAMPLE, files: [] }, gone);
		const other = modalState.open(confirm("Other app"), open);

		modalState.cancelFor(gone);
		expect(await Promise.all([shown, waiting])).toEqual([false, null]);
		expect(title()).toBe("Delete file");
		modalState.close(true);
		expect(title()).toBe("Other app");
		modalState.close(true);
		expect(await Promise.all([shell, other])).toEqual([true, true]);
	});

	it("cancel at once what an ended app session asks for afterwards", async () => {
		const gone: ModalOwner = {};
		modalState.cancelFor(gone);
		expect(await modalState.open(confirm("Late"), gone)).toBe(false);
		expect(
			await modalState.open({ kind: "choose-cloud", source: EXAMPLE, files: [] }, gone),
		).toBeNull();
		expect(modalState.current()).toBeUndefined();
	});
});

it("knows a request that is shown or waits from one that has left", async () => {
	const first = { kind: "window-sign-in" } as const;
	const second = { kind: "sign-in", view: "sign-in" } as const;
	const answers = [modalState.open(first), modalState.open(second)];
	expect(modalState.pending(first) && modalState.pending(second)).toBe(true);
	modalState.cancel(first);
	expect(modalState.pending(first)).toBe(false);
	expect(modalState.pending(second)).toBe(true);
	modalState.cancel(second);
	expect(await Promise.all(answers)).toEqual([false, false]);
	expect(modalState.pending(second)).toBe(false);
});

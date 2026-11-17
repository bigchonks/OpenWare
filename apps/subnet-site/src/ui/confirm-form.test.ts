import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, TIMED_OUT } from "../errors.ts";
import { ConfirmForm } from "./confirm-form.tsx";

const releases = { baseUrl: "http://releases.test", token: "t", service: "release service" };

let dispose = () => {};

function mount(props: {
	run: () => Promise<string>;
	validate?: () => string | null;
	onReview?: () => void;
}) {
	const onDone = vi.fn();
	const host = document.createElement("div");
	document.body.append(host);
	dispose = render(
		() =>
			createComponent(ConfirmForm, {
				id: "promote",
				reviewLabel: "Review promotion",
				confirmLabel: "Promote",
				summary: () => "Production will serve the staging release.",
				connection: () => releases,
				needsReason: false,
				onDone,
				...props,
			}),
		host,
	);
	const button = (label: string) =>
		[...host.querySelectorAll("button")].find((entry) => entry.textContent === label);
	const review = () =>
		(host.querySelector("form") as HTMLFormElement).dispatchEvent(
			new Event("submit", { bubbles: true, cancelable: true }),
		);
	const alert = () => host.querySelector('[role="alert"]')?.textContent ?? null;
	return { host, onDone, button, review, alert };
}

afterEach(() => {
	dispose();
	document.body.replaceChildren();
});

describe("ConfirmForm", () => {
	it("runs the change only after it is confirmed", async () => {
		const run = vi.fn(async () => "Production now serves r2.");
		const form = mount({ run });
		form.review();
		expect(run).not.toHaveBeenCalled();
		form.button("Promote")?.click();
		await vi.waitFor(() => expect(form.onDone).toHaveBeenCalledOnce());
		expect(form.host.querySelector('[role="status"]')?.textContent).toBe(
			"Production now serves r2.",
		);
	});

	it("does not offer a change whose fields are wrong", () => {
		const onReview = vi.fn();
		const form = mount({
			run: async () => "",
			validate: () => "pdf-tolkit is not a known project.",
			onReview,
		});
		form.review();
		expect(form.alert()).toBe("pdf-tolkit is not a known project.");
		expect(form.button("Promote")).toBeUndefined();
		expect(onReview).not.toHaveBeenCalled();
	});

	it("tells the caller when the confirmation is shown", () => {
		const onReview = vi.fn();
		const form = mount({ run: async () => "", validate: () => null, onReview });
		form.review();
		expect(onReview).toHaveBeenCalledOnce();
		expect(form.button("Promote")).toBeDefined();
	});

	it("says a change that timed out may have been made, and reloads the state", async () => {
		const form = mount({
			run: async () => {
				throw new ApiError(TIMED_OUT, "No answer");
			},
		});
		form.review();
		form.button("Promote")?.click();
		await vi.waitFor(() => expect(form.alert()).not.toBeNull());
		expect(form.alert()).toBe(
			"The release service at http://releases.test did not answer in time. The change may still have been made: check the refreshed state before trying again.",
		);
		expect(form.onDone).toHaveBeenCalledOnce();
		expect(form.button("Review promotion")).toBeDefined();
	});

	it("reports a refused change without reloading", async () => {
		const form = mount({
			run: async () => {
				throw new ApiError(409, "Already current");
			},
		});
		form.review();
		form.button("Promote")?.click();
		await vi.waitFor(() => expect(form.alert()).toBe("Already current"));
		expect(form.onDone).not.toHaveBeenCalled();
	});
});

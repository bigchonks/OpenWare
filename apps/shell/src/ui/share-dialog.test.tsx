import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { modalState } from "../services/modal.ts";
import { ModalHost } from "./modal-host.tsx";

const DOCUMENT = { id: "0b6f2c1e-8d2a-4c7e-9f00-3a1b2c3d4e5f", title: "Trip", tool: "slides" };

let dispose = () => {};
let answers: Response[];
const asked = vi.fn(async (_url: string, _init?: RequestInit) => answers.shift() as Response);

beforeEach(() => {
	Object.assign(HTMLDialogElement.prototype, {
		showModal(this: HTMLDialogElement) {
			this.open = true;
		},
		close(this: HTMLDialogElement) {
			this.open = false;
		},
	});
	asked.mockClear();
	vi.stubGlobal("fetch", asked);
});
afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

const error = (status: number, message: string) =>
	Response.json({ error: { code: "X", message } }, { status });
const button = (name: string) =>
	[...document.querySelectorAll("button")].find(
		(found) => found.textContent?.trim() === name || found.ariaLabel === name,
	) as HTMLButtonElement;
const field = () => document.getElementById("share-email") as HTMLInputElement;
const text = () => document.querySelector(".modal")?.textContent ?? "";

function open(...given: Response[]) {
	answers = given;
	dispose = render(() => <ModalHost />, document.body);
	return modalState.open({ kind: "share", document: DOCUMENT });
}
function invite(address: string) {
	field().value = address;
	field().dispatchEvent(new InputEvent("input", { bubbles: true }));
	field().form?.requestSubmit();
}

it("invites, says when the email did not go out, and keeps an address that was refused", async () => {
	const done = open(
		Response.json({ people: [], link: null }),
		Response.json({
			people: [{ email: "grace@example.com", role: "view" }],
			link: null,
			emailed: false,
		}),
		error(429, "You can invite 50 people a day. Share the link instead"),
	);
	await vi.waitFor(() => expect(button("Create link")).toBeDefined());
	expect(document.activeElement).toBe(field());
	invite(" grace@example.com ");
	await vi.waitFor(() => expect(text()).toContain("the email could not be sent"));
	expect(JSON.parse(String(asked.mock.calls[1]?.[1]?.body))).toEqual({
		email: "grace@example.com",
		role: "view",
	});
	expect(field().value).toBe("");
	expect(button("Remove grace@example.com")).toBeDefined();

	invite("alan@example.com");
	await vi.waitFor(() =>
		expect(document.querySelector("[role=alert]")?.textContent).toContain("50 people a day"),
	);
	expect(field().value).toBe("alan@example.com");
	button("Done").click();
	expect(await done).toBeNull();
});

it("offers to try again when it cannot load who the document is shared with", async () => {
	void open(
		error(503, "Accounts are not available"),
		Response.json({ people: [], link: { token: "token", role: "view" } }),
	);
	await vi.waitFor(() => expect(button("Try again")).toBeDefined());
	button("Try again").click();
	await vi.waitFor(() => expect(button("Copy link")).toBeDefined());
	const link = document.querySelector<HTMLInputElement>(".share-link input");
	expect(link?.value).toBe(`${location.origin}/t/slides?session=${DOCUMENT.id}&shared=token`);
});

import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LedgerPage } from "./ledger-page.tsx";

const HEAD = 120;
let dispose = () => {};
let host: HTMLElement;
let recordsFail = false;

/** A ledger holding records 0 to `HEAD`, answering as the coordinator does. */
const fetchMock = vi.fn(async (url: string) => {
	const { pathname, searchParams } = new URL(url);
	if (pathname === "/v1/ledger/head") return Response.json({ seq: HEAD });
	if (recordsFail) return Response.json({ detail: "busy" }, { status: 503 });
	const after = Number(searchParams.get("after"));
	const limit = Number(searchParams.get("limit"));
	return Response.json(
		Array.from({ length: limit }, (_, index) => ({
			seq: after + 1 + index,
			kind: "round",
			round: 1,
			body: {},
			hash: "",
		})),
	);
});

const newestShown = () => host.querySelector("tbody th")?.textContent;
const pager = () => {
	const [newer, older] = host.querySelectorAll<HTMLButtonElement>(".pager button");
	if (newer === undefined || older === undefined) throw new Error("The pager is not on show.");
	return { newer, older };
};

beforeEach(() => {
	recordsFail = false;
	vi.stubGlobal("fetch", fetchMock);
	host = document.createElement("div");
	document.body.append(host);
	dispose = render(() => createComponent(LedgerPage, {}), host);
});

afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

it("pages back to the oldest records and forward again", async () => {
	await vi.waitFor(() => expect(newestShown()).toBe("120"));
	expect(pager().newer.disabled).toBe(true);

	pager().older.click();
	await vi.waitFor(() => expect(newestShown()).toBe("70"));
	expect(pager().newer.disabled).toBe(false);
	expect(pager().older.disabled).toBe(false);

	pager().older.click();
	await vi.waitFor(() => expect(newestShown()).toBe("20"));
	expect(pager().older.disabled).toBe(true);

	pager().newer.click();
	await vi.waitFor(() => expect(newestShown()).toBe("70"));
});

it("keeps the pager on the page on show while the page asked for cannot be read", async () => {
	await vi.waitFor(() => expect(newestShown()).toBe("120"));

	recordsFail = true;
	pager().older.click();
	await vi.waitFor(() => expect(host.querySelector('[role="alert"]')).not.toBeNull());
	expect(newestShown()).toBe("120");
	expect(pager().newer.disabled).toBe(true);
	expect(pager().older.disabled).toBe(false);

	recordsFail = false;
	pager().older.click();
	await vi.waitFor(() => expect(newestShown()).toBe("70"));
	expect(host.querySelector('[role="alert"]')).toBeNull();
	expect(pager().newer.disabled).toBe(false);
});

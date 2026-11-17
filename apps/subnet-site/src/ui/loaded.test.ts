import { createComponent, createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Polled } from "../polled.ts";
import { Updated } from "./loaded.tsx";

function resource(updatedAt: string | null, overrides: Partial<Polled<unknown>> = {}) {
	const polled: Polled<unknown> = {
		value: () => null,
		error: () => null,
		loading: () => false,
		updatedAt: () => (updatedAt === null ? null : new Date(updatedAt)),
		enabled: () => true,
		polling: () => true,
		refresh: vi.fn(async () => {}),
		...overrides,
	};
	return polled;
}

let dispose = () => {};

function mount(polled: Polled<unknown> | Polled<unknown>[]) {
	const host = document.createElement("div");
	document.body.append(host);
	dispose = render(() => createComponent(Updated, { polled }), host);
	return host;
}

afterEach(() => {
	dispose();
	document.body.replaceChildren();
});

describe("Updated", () => {
	it("shows when the resource loaded longest ago was loaded", () => {
		const host = mount([
			resource("2026-11-05T09:00:20Z"),
			resource("2026-11-05T09:00:05Z"),
			resource(null),
		]);
		expect(host.textContent).toContain("Updated 2026-11-05 09:00:05 UTC.");
		expect(host.textContent).toContain("Refreshes every 10 seconds.");
	});

	it("says so while nothing has loaded", () => {
		expect(mount(resource(null)).textContent).toContain("Not loaded yet.");
	});

	it("refreshes every resource", () => {
		const resources = [resource(null), resource(null)];
		mount(resources).querySelector("button")?.click();
		for (const entry of resources) expect(entry.refresh).toHaveBeenCalledOnce();
	});

	it("is busy while any resource is loading", () => {
		const [loading, setLoading] = createSignal(true);
		const button = mount([resource(null), resource(null, { loading })]).querySelector("button");
		expect(button?.disabled).toBe(true);
		expect(button?.textContent).toBe("Refreshing...");
		setLoading(false);
		expect(button?.disabled).toBe(false);
	});

	it("leaves out resources that are switched off", () => {
		const off = resource(null, { enabled: () => false, loading: () => true });
		const host = mount([off, resource("2026-11-05T09:00:05Z")]);
		expect(host.textContent).toContain("Updated 2026-11-05 09:00:05 UTC.");
		host.querySelector("button")?.click();
		expect(off.refresh).not.toHaveBeenCalled();
	});

	it("shows nothing when every resource is switched off", () => {
		expect(mount(resource(null, { enabled: () => false })).textContent).toBe("");
	});

	it("says when the page no longer refreshes on its own, and still offers a refresh", () => {
		const settled = resource("2026-11-05T09:00:05Z", { polling: () => false });
		const host = mount(settled);
		expect(host.textContent).not.toContain("Refreshes every");
		expect(host.textContent).toContain(
			"It is not expected to change, so it is not refreshed on its own.",
		);
		host.querySelector("button")?.click();
		expect(settled.refresh).toHaveBeenCalledOnce();
	});
});

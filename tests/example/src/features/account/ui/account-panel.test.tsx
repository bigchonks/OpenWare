import { type Openware, themeFor } from "@openware/tool-sdk";
import { createFakePlatform, TEST_USER } from "@openware/tool-sdk/testing";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { AccountPanel } from "./account-panel.tsx";

describe("AccountPanel", () => {
	it("shows the user's plan and entitlement", async () => {
		const platform = createFakePlatform({
			user: { ...TEST_USER, plan: "openware" },
			entitlements: new Set(["example.render"]),
		});
		render(() => <AccountPanel openware={platform.openware} />);
		expect(await screen.findByText("Test User (Openware plan)")).toBeTruthy();
		expect(await screen.findByText("Server rendering is included in your plan.")).toBeTruthy();
	});

	it("saves a note to the cloud, lists it and opens it", async () => {
		const platform = createFakePlatform();
		render(() => <AccountPanel openware={platform.openware} />);
		fireEvent.click(screen.getByRole("button", { name: "Save note to cloud" }));
		await waitFor(() => expect(platform.cloud.size).toBe(1));
		expect(await screen.findByText(/^note-.*\.txt/)).toBeTruthy();
		await waitFor(() =>
			expect(platform.toasts).toEqual([{ message: "Saved to cloud", kind: "success" }]),
		);

		fireEvent.click(screen.getByRole("button", { name: "Open from cloud" }));
		expect((await screen.findByTestId("opened")).textContent).toMatch(
			/Saved from the example tool/,
		);
	});

	it("shows a failed cloud action in an alert", async () => {
		const platform = createFakePlatform({ pickCloudFile: () => "missing" });
		render(() => <AccountPanel openware={platform.openware} />);
		fireEvent.click(screen.getByRole("button", { name: "Open from cloud" }));
		expect((await screen.findByRole("alert")).textContent).toContain('No cloud file "missing"');
	});

	it("lists no cloud files for a signed-out user, and leaves sign-in to Openware", async () => {
		const platform = createFakePlatform({ user: null });
		render(() => <AccountPanel openware={platform.openware} />);
		expect(await screen.findByText("Sign in to keep files in the cloud.")).toBeTruthy();
		expect(platform.calls.map((call) => call.method)).not.toContain("cloud.list");
		// The buttons stay: Openware offers sign-in when one is pressed, and says how it went.
		const save = screen.getByRole("button", { name: "Save note to cloud" }) as HTMLButtonElement;
		expect(save.disabled).toBe(false);
		fireEvent.click(save);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Sign in to use cloud storage",
		);
	});

	it("queues a render job", async () => {
		const platform = createFakePlatform();
		render(() => <AccountPanel openware={platform.openware} />);
		fireEvent.click(screen.getByRole("button", { name: "Queue render" }));
		await waitFor(() => expect(platform.renderJobs).toHaveLength(1));
		expect(platform.renderJobs[0]?.kind).toBe("example.echo");
	});

	it("shows a failed load in an alert", async () => {
		const platform = createFakePlatform({ capabilities: ["ui.theme"] });
		render(() => <AccountPanel openware={platform.openware} />);
		expect(await screen.findByRole("alert")).toBeTruthy();
	});

	it("follows the theme until it is removed, then stops listening", async () => {
		const platform = createFakePlatform();
		const stopped = vi.fn();
		const openware: Openware = {
			...platform.openware,
			ui: {
				...platform.openware.ui,
				onThemeChange: (listener) => {
					const stop = platform.openware.ui.onThemeChange(listener);
					return () => {
						stopped();
						stop();
					};
				},
			},
		};
		const { unmount } = render(() => <AccountPanel openware={openware} />);
		expect(screen.getByTestId("theme").textContent).toBe("Theme: light");
		platform.setTheme(themeFor("dark"));
		expect(screen.getByTestId("theme").textContent).toBe("Theme: dark");
		expect(stopped).not.toHaveBeenCalled();

		unmount();
		expect(stopped).toHaveBeenCalledTimes(1);
	});
});

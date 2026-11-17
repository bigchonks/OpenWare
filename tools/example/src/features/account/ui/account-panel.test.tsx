import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { type Suite, themeFor } from "@suite/tool-sdk";
import { createFakePlatform, TEST_USER } from "@suite/tool-sdk/testing";
import { describe, expect, it, vi } from "vitest";
import { AccountPanel } from "./account-panel.tsx";

describe("AccountPanel", () => {
	it("shows the user's plan and entitlement", async () => {
		const platform = createFakePlatform({
			user: { ...TEST_USER, plan: "suite" },
			entitlements: new Set(["example.render"]),
		});
		render(() => <AccountPanel suite={platform.suite} />);
		expect(await screen.findByText("Test User (Suite plan)")).toBeTruthy();
		expect(await screen.findByText("Server rendering is included in your plan.")).toBeTruthy();
	});

	it("saves a note to the cloud, lists it and opens it", async () => {
		const platform = createFakePlatform();
		render(() => <AccountPanel suite={platform.suite} />);
		fireEvent.click(screen.getByRole("button", { name: "Save note to cloud" }));
		await waitFor(() => expect(platform.cloud.size).toBe(1));
		expect(await screen.findByText(/^note-.*\.txt/)).toBeTruthy();
		expect(platform.toasts).toEqual([{ message: "Saved to cloud", kind: "success" }]);

		fireEvent.click(screen.getByRole("button", { name: "Open from cloud" }));
		expect((await screen.findByTestId("opened")).textContent).toMatch(
			/Saved from the example tool/,
		);
	});

	it("shows a failed cloud action in an alert", async () => {
		const platform = createFakePlatform({ pickCloudFile: () => "missing" });
		render(() => <AccountPanel suite={platform.suite} />);
		fireEvent.click(screen.getByRole("button", { name: "Open from cloud" }));
		expect((await screen.findByRole("alert")).textContent).toContain('No cloud file "missing"');
	});

	it("skips the cloud for signed-out users", async () => {
		const platform = createFakePlatform({ user: null });
		render(() => <AccountPanel suite={platform.suite} />);
		const save = screen.getByRole("button", { name: "Save note to cloud" }) as HTMLButtonElement;
		await waitFor(() => expect(save.disabled).toBe(true));
		expect(
			(screen.getByRole("button", { name: "Open from cloud" }) as HTMLButtonElement).disabled,
		).toBe(true);
		expect(
			(screen.getByRole("button", { name: "Queue render" }) as HTMLButtonElement).disabled,
		).toBe(false);
		expect(screen.getByText("Sign in to keep files in the cloud.")).toBeTruthy();
		expect(platform.calls.map((call) => call.method)).not.toContain("cloud.list");
	});

	it("queues a render job", async () => {
		const platform = createFakePlatform();
		render(() => <AccountPanel suite={platform.suite} />);
		fireEvent.click(screen.getByRole("button", { name: "Queue render" }));
		await waitFor(() => expect(platform.renderJobs).toHaveLength(1));
		expect(platform.renderJobs[0]?.kind).toBe("example.echo");
	});

	it("knows a signed-out user when the rest of loading fails", async () => {
		const platform = createFakePlatform({
			user: null,
			capabilities: ["ui.theme", "user.current"],
		});
		render(() => <AccountPanel suite={platform.suite} />);
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(
			(screen.getByRole("button", { name: "Save note to cloud" }) as HTMLButtonElement).disabled,
		).toBe(true);
	});

	it("does not take a failed user lookup for a signed-out user", async () => {
		const platform = createFakePlatform({ capabilities: ["ui.theme"] });
		render(() => <AccountPanel suite={platform.suite} />);
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(
			(screen.getByRole("button", { name: "Save note to cloud" }) as HTMLButtonElement).disabled,
		).toBe(false);
	});

	it("follows the theme until it is removed, then stops listening", async () => {
		const platform = createFakePlatform();
		const stopped = vi.fn();
		const suite: Suite = {
			...platform.suite,
			ui: {
				...platform.suite.ui,
				onThemeChange: (listener) => {
					const stop = platform.suite.ui.onThemeChange(listener);
					return () => {
						stopped();
						stop();
					};
				},
			},
		};
		const { unmount } = render(() => <AccountPanel suite={suite} />);
		expect(screen.getByTestId("theme").textContent).toBe("Theme: light");
		platform.setTheme(themeFor("dark"));
		expect(screen.getByTestId("theme").textContent).toBe("Theme: dark");
		expect(stopped).not.toHaveBeenCalled();

		unmount();
		expect(stopped).toHaveBeenCalledTimes(1);
	});
});

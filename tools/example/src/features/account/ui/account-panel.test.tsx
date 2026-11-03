import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { createFakePlatform, TEST_USER } from "@suite/tool-sdk/testing";
import { describe, expect, it } from "vitest";
import { AccountPanel } from "./account-panel.tsx";

describe("AccountPanel", () => {
	it("shows the user's plan and entitlement", async () => {
		const platform = createFakePlatform({
			user: { ...TEST_USER, plan: "suite" },
			entitlements: new Set(["example.cloud"]),
		});
		render(() => <AccountPanel suite={platform.suite} />);
		expect(await screen.findByText("Test User (Suite plan)")).toBeTruthy();
		expect(await screen.findByText("Cloud storage is included in your plan.")).toBeTruthy();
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

	it("queues a render job", async () => {
		const platform = createFakePlatform();
		render(() => <AccountPanel suite={platform.suite} />);
		fireEvent.click(screen.getByRole("button", { name: "Queue render" }));
		await waitFor(() => expect(platform.renderJobs).toHaveLength(1));
		expect(platform.renderJobs[0]?.kind).toBe("example.echo");
	});
});

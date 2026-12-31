import { openTool } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";

// The app is the Example, which says how long and how loud it recorded. The browser has a microphone
// that beeps in place of the computer's.

test.skip(({ browserName }) => browserName === "webkit", "Playwright's WebKit has no microphone");
test.skip(
	({ browserName }) => browserName === "firefox" && !process.env.OPENWARE_TEST_SOUND,
	"Firefox starts no sound on a computer without a sound device; OPENWARE_TEST_SOUND=1 says it has one",
);
test.use({
	launchOptions: async ({ browserName }, use) => {
		await use(
			browserName === "chromium"
				? { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }
				: {
						firefoxUserPrefs: {
							"media.navigator.streams.fake": true,
							"media.navigator.permission.disabled": true,
						},
					},
		);
	},
});

const sign = (page: Page) => page.getByRole("img", { name: "Microphone on: Example" });

test("an app records what the microphone hears, and Openware shows that it does", async ({
	page,
	context,
	browserName,
}) => {
	test.slow();
	if (browserName === "chromium") await context.grantPermissions(["microphone"]);
	const app = await openTool(page, "example");
	const said = app.getByText(/^Record(ing|ed) .* s, peak/);
	await expect(
		app.getByRole("combobox", { name: "Microphone" }).getByRole("option"),
	).not.toHaveCount(0);
	await expect(sign(page)).toBeHidden();
	await app.getByRole("button", { name: "Record" }).click();
	// The browser asks no more, so Openware asks about the app, once.
	if (browserName === "chromium") {
		const asked = page.getByRole("dialog", { name: "Use your microphone?" });
		await asked.getByRole("button", { name: "Allow" }).click();
	}
	await expect(said).toHaveText(/^Recording [1-9]\d*\.\d s, peak (1|0\.[1-9])/, {
		timeout: 15_000,
	});
	await expect(sign(page)).toBeVisible();
	await app.getByRole("button", { name: "Stop" }).click();
	await expect(said).toHaveText(/^Recorded/);
	await expect(sign(page)).toBeHidden();
	await app.getByRole("button", { name: "Record" }).click();
	await expect(said).toHaveText(/^Recording [1-9]/, { timeout: 15_000 });

	// A recording ends with its app.
	await page.getByRole("button", { name: "Close Example" }).click();
	await page.getByRole("button", { name: "Close session" }).click();
	await expect(sign(page)).toBeHidden();
});

test("an app hears nothing when the person does not allow it", async ({
	page,
	context,
	browserName,
}) => {
	test.skip(browserName !== "chromium", "Only Chromium's permissions can be set");
	const app = await openTool(page, "example");
	await context.grantPermissions(["microphone"]);
	await app.getByRole("button", { name: "Record" }).click();
	await page
		.getByRole("dialog", { name: "Use your microphone?" })
		.getByRole("button", { name: "Cancel" })
		.click();
	await expect(app.getByRole("alert")).toHaveText("The microphone was not allowed");
	await expect(sign(page)).toBeHidden();
	// Its own frame gets no microphone at all.
	const inFrame = page.frames().find((frame) => frame !== page.mainFrame());
	const refused = await inFrame?.evaluate(() =>
		(
			navigator.mediaDevices?.getUserMedia({ audio: true }) ?? Promise.reject(new Error("none"))
		).then(
			() => "heard",
			() => "refused",
		),
	);
	expect(refused).toBe("refused");
});

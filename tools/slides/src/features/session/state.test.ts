// @vitest-environment node
// jsdom's TextEncoder makes bytes that are no Uint8Array of these tests.

import { createFakePlatform, type FakePlatform } from "@openware/tool-sdk/testing";
import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { clearPng } from "../../model/clear-png.ts";

type Options = NonNullable<Parameters<typeof createFakePlatform>[0]>;

function device(options: Options = {}): FakePlatform {
	return createFakePlatform({ capabilities: ["session.state", "storage.scratch"], ...options });
}

/** A new presentation in a session that `platform` keeps. */
async function started({ openware }: FakePlatform) {
	const session = await createSession(openware);
	await session.run("file.new");
	return session;
}

/** A picture file that differs from those with other names. */
function picture(name: string) {
	return { name, bytes: Uint8Array.of(...clearPng(), ...new TextEncoder().encode(name)) };
}

test("Only changes are saved, and not the presentation Slides starts with", async () => {
	const platform = device();
	const session = await started(platform);
	await session.run("slide.select", { slide: 1 });
	expect(platform.sessionSaves).toEqual([]);
	await session.run("slide.new");
	await session.run("slide.select", { slide: 1 });
	expect(platform.sessionSaves.map(({ title }) => title)).toEqual(["Presentation1"]);
});

test("Unsaved changes, the view and the file come back", async () => {
	const { openware } = device();
	const session = await createSession(openware);
	await session.run("file.new");
	await session.run("slide.new");
	await session.run("view.slide-sorter");
	const unsaved = await createSession(openware);
	expect(unsaved.state().slides).toHaveLength(2);
	expect(unsaved.state().view).toBe("slide-sorter");
	await expect(unsaved.run("file.new")).rejects.toThrow("Presentation1");
	await unsaved.save({ name: "plan", format: "ppsx" });
	const saved = await createSession(openware);
	expect(saved.state().presentation.name).toBe("plan.ppsx");
	expect((await saved.save()).name).toBe("plan.ppsx");
	await saved.run("file.new");
});

test("Pictures a device lacks are named once each, and the first device still finds them", async () => {
	const own = device();
	const session = await started(own);
	const files = [picture("photo.png"), picture("logo.png"), picture("photo.png")];
	await session.run("insert.pictures", { files });
	const other = device({ sessionState: own.sessionState });
	const elsewhere = await createSession(other.openware);
	expect(elsewhere.state().problem).toBe(
		"photo.png is not on this device. logo.png is not on this device.",
	);
	const frames = (tool: typeof session) =>
		tool.state().slides[0]?.objects.map(({ name, left, top, width, height }) => {
			return { name, left, top, width, height };
		});
	expect(frames(elsewhere)).toEqual(frames(session));
	await elsewhere.save({ format: "pdf" });
	await elsewhere.run("slide.new");
	expect(other.scratch.size).toBe(0);
	const back = device({ sessionState: other.sessionState });
	for (const [path, data] of own.scratch) back.scratch.set(path, data);
	expect((await createSession(back.openware)).state().problem).toBeNull();
});

test("A picture there is no room for is told of, and the change stays", async () => {
	const platform = device({ scratchQuota: 10 });
	const session = await started(platform);
	await session.run("insert.pictures", { files: [picture("photo.png")] });
	expect(session.state().problem).toContain("photo.png could not be kept");
	expect(session.state().slides[0]?.objects.at(-1)?.kind).toBe("picture");
	expect(platform.sessionSaves).toHaveLength(1);
});

test("A session that cannot be read stays as it is, beside a new presentation", async () => {
	const noPackage = { name: "a.pptx", hasFile: true, hasUnsavedChanges: false, parts: {} };
	for (const sessionState of [{ later: true }, noPackage]) {
		const platform = device({ sessionState });
		const session = await createSession(platform.openware);
		expect(session.state().problem).toContain("cannot reopen");
		expect(session.state().presentation.name).toBe("Presentation1");
		await session.run("slide.new");
		expect(platform.sessionSaves).toEqual([]);
	}
});

// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { sampleSlide } from "./state.ts";

let session: ReturnType<typeof createSession>;

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
});

const name = () => session.state().presentation?.name;

/** The open presentation as a template, whose first slide has the title given. */
async function template(title: string) {
	await session.run("text.edit", { object: "Title 1" });
	await session.run("text.type", { text: title });
	return await session.save({ format: "potx" });
}

it("starts in the Openware theme when no theme is given, and numbers what it starts", async () => {
	await session.run("file.new-from-theme");
	expect(name()).toBe("Presentation2");
	expect(session.state().presentation?.masters[0]?.theme.name).toBe("Openware");
	await session.run("file.new-from-theme", { theme: "Night", variant: 2 });
	expect(name()).toBe("Presentation3");
	expect(session.state().presentation?.masters[0]?.theme.name).toBe("Night");
});

it("leaves the presentation as it was for a theme or variant that there is none of", async () => {
	await expect(session.run("file.new-from-theme", { theme: "Lagoon" })).rejects.toThrow("Harbor");
	await expect(session.run("file.new-from-theme", { variant: 5 })).rejects.toThrow("1 to 4");
	expect(name()).toBe("Presentation1");
});

it("starts from a template, asking first about unsaved changes", async () => {
	const file = await template("Weekly report");
	await session.run("slide.new");
	const start = (unsaved?: string) =>
		session.run("file.new-from-template", { files: [file], unsaved });
	await expect(start()).rejects.toThrow("Do you want to save the changes");
	expect(session.state().problem).toBeNull();
	await start("cancel");
	expect(session.state().slides).toHaveLength(2);
	await start("discard");
	expect(session.state().slides.map((slide) => slide.name)).toEqual(["Weekly report"]);
	expect(name()).toBe("Presentation2");
});

it("asks for a file when it is given none", async () => {
	await expect(session.run("file.new-from-template", { files: [null] })).rejects.toThrow(
		"Choose a template",
	);
});

it("shows a theme as a Title Slide titled with its name", () => {
	const slide = sampleSlide("Harbor", 3);
	expect(slide?.title).toBe("Harbor");
	expect(slide?.master.theme.colours.accent1).toBe("#00A6A6");
});

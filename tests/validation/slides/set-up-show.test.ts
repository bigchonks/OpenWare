import { expect, test } from "vitest";
import {
	dialogSettings,
	find,
	makeDeck,
	numbers,
	openFile,
	openFixture,
	random,
	savePptx,
} from "./support.ts";
import {
	drawn,
	effectOn,
	effectsOf,
	expectDialog,
	FADE,
	madeDeck,
	on,
	showOf,
	showSettings,
	steps,
	wait,
} from "./support-show.ts";

test("slides.set-up-show.kiosk", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("show.set-up", { showType: "kiosk" });
	const settings = showSettings(await savePptx(tool));
	expect(find(settings, "p:kiosk"), "p:showPr's p:kiosk").toBeDefined();
	expect(on(settings?.attributes.loop), "p:showPr's loop").toBe(true);
	expect(await dialogSettings(tool, "show.set-up")).toMatchObject({
		showType: "kiosk",
		loop: true,
	});
	// Loop continuously until 'Esc' is disabled: typing false into it leaves it checked.
	expect(await dialogSettings(tool, "show.set-up", { loop: false })).toMatchObject({
		showType: "kiosk",
		loop: true,
	});
});

test("slides.set-up-show.kiosk-show", async () => {
	const values = random("slides.set-up-show.kiosk-show");
	const after = steps(values, [0.5, 2], 0.5);
	const tool = await openFixture("deck.pptx");
	await tool.run("show.set-up", { showType: "kiosk" });
	await tool.run("slide.select-all");
	await tool.run("transition.timing", { after });
	await tool.run("show.from-beginning");
	await tool.run("show.next");
	expect(showOf(tool).slide).toBe(1);
	await wait(tool, after);
	expect(showOf(tool).slide).toBe(2);
	await wait(tool, 2 * after);
	expect(showOf(tool)).toMatchObject({ slide: 1, screen: "slide" });
	await tool.run("show.end");
	expect(tool.state().show).toBeNull();
});

test("slides.set-up-show.range", async () => {
	const values = random("slides.set-up-show.range");
	const deck = makeDeck(values, { slides: values.int(3, 6) });
	const count = deck.titles.length;
	const from = values.int(2, count - 1);
	const to = values.int(from + 1, count);
	const tool = await openFile(deck.file);
	await tool.run("show.set-up", { slides: "range", from, to, loop: true });
	await tool.run("show.from-beginning");
	expect(showOf(tool).slide).toBe(from);
	for (const position of numbers(from + 1, to)) {
		await tool.run("show.next");
		expect(showOf(tool)).toMatchObject({ slide: position, screen: "slide" });
	}
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({ slide: from, screen: "slide" });
});

test("slides.set-up-show.without-animation", async () => {
	const { deck, box } = madeDeck(random("slides.set-up-show.without-animation"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("show.set-up", { withoutAnimation: true });
	await tool.run("show.from-current");
	expect(showOf(tool)).toMatchObject({ slide: 3, steps: 0 });
	expect(drawn(tool, box.name).opacity).toBe(1);
	await tool.run("show.next");
	expect(showOf(tool).screen).toBe("end");
	await tool.run("show.end");
	expect(effectsOf(tool, 3).map((each) => [each.object, each.effect])).toEqual([
		[box.name, "Fade"],
	]);
});

test("slides.set-up-show.manual", async () => {
	const values = random("slides.set-up-show.manual");
	const after = steps(values, [1, 4], 0.5);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("transition.timing", { after });
	await tool.run("show.set-up", { advance: "manual" });
	await tool.run("show.from-beginning");
	await wait(tool, after + 1);
	expect(showOf(tool).slide).toBe(1);
	await tool.run("show.end");
	expect((await dialogSettings(tool, "show.set-up")).advance).toBe("manual");
});

test("slides.set-up-show.settings", async () => {
	const values = random("slides.set-up-show.settings");
	// A colour other than the default #FF0000, which is above the range.
	const colour = () => `#${values.int(0, 0xfeffff).toString(16).toUpperCase().padStart(6, "0")}`;
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await expectDialog(
		tool,
		"show.set-up",
		{
			showType: "speaker",
			loop: false,
			withoutAnimation: false,
			penColour: "#FF0000",
			laserColour: "#FF0000",
			slides: "all",
			from: 1,
			to: 1,
			advance: "timings",
		},
		[
			{ showType: values.pick(["individual", "kiosk"]) },
			{ loop: true },
			{ withoutAnimation: true },
			{ penColour: colour() },
			{ laserColour: colour() },
			{ slides: "range" },
			// From and To are enabled by the From radio, Show slides' range.
			{ slides: "range", from: values.int(2, 3) },
			{ slides: "range", to: values.int(2, 3) },
			{ advance: "manual" },
		],
	);
});

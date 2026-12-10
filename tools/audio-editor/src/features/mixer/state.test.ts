import { expect, test } from "vitest";
import { mixerCommands, mixerOpen, setMixerOpen } from "./state.ts";

test("the Mixer opens from View > Mixer and stays open until closed", () => {
	expect(mixerOpen()).toBe(false);
	for (const command of mixerCommands) command.run({});
	expect(mixerOpen()).toBe(true);
	setMixerOpen(false);
	expect(mixerOpen()).toBe(false);
});

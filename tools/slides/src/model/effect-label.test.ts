// @vitest-environment node
import { expect, it } from "vitest";
import { dialogChoices, EFFECT_CLASSES, menuEffects } from "./effect-gallery.ts";
import { effectLabel } from "./effect-label.ts";
import { TEXT_SEQUENCES } from "./effects.ts";

const EFFECTS = EFFECT_CLASSES.flatMap((kind) => [
	...menuEffects(kind).map((effect) => ({ name: effect.name, effect })),
	...dialogChoices(kind),
]);

it("names every effect and each of its options", () => {
	const names = new Set(EFFECTS.map(({ name }) => name));
	const options = new Set(EFFECTS.flatMap(({ effect }) => effect.options.flat()));
	for (const name of names) expect(effectLabel("effect", name)).toBe(name);
	for (const name of [...options, ...TEXT_SEQUENCES]) {
		expect(effectLabel("option", name)).toBe(name);
	}
});

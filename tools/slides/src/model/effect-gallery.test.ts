// @vitest-environment node
import { expect, it } from "vitest";
import { type AnimatedObject, withEffect } from "./animate-objects.ts";
import {
	dialogChoices,
	EFFECT_CLASSES,
	type EffectChoice,
	menuEffects,
	readPreset,
} from "./effect-gallery.ts";
import { lookWith } from "./effect-look.ts";
import { effectsOf } from "./effects.ts";
import { element } from "./xml.ts";

const BOX: AnimatedObject = {
	id: "4",
	isShape: true,
	hasBackground: true,
	paragraphs: [{ index: 0, isFirst: true }],
	usualSequence: "As One Object",
};
const STAGE = {
	object: { left: 100, top: 100, width: 200, height: 100 },
	slide: { width: 960, height: 540 },
};

/** The effect of a slide on which Box has only the given one. */
function writtenEffect(choice: EffectChoice) {
	const [effect] = effectsOf(withEffect(element("p:sld"), [BOX], choice));
	if (effect === undefined) throw new Error(`${choice.name} is not in the file`);
	return effect;
}

/** Every effect with each of its options in turn, the others as they are at first. */
const EVERY = EFFECT_CLASSES.flatMap((kind) =>
	[
		...menuEffects(kind).map((effect) => ({ name: effect.name, effect, chosen: effect.usual })),
		...dialogChoices(kind),
	].flatMap(({ effect, name }) => {
		const { options, usual } = effect;
		const varied = options.flatMap((list, at) =>
			list.map((option) => usual.map((each, place) => (place === at ? option : each))),
		);
		return [usual, ...varied].map((chosen) => ({ name, effect, chosen }));
	}),
);

it("reads each effect back from a file with its options", () => {
	for (const choice of EVERY) {
		expect(readPreset(writtenEffect(choice).source)).toEqual({
			effect: choice.effect,
			chosen: choice.chosen,
		});
	}
});

it("draws every effect at every moment, and leaves entrances shown and exits hidden", () => {
	for (const choice of EVERY) {
		const effect = writtenEffect(choice);
		const lookAt = (share: number) => lookWith([{ effect, time: share * effect.duration }], STAGE);
		for (const share of [0, 0.3, 0.7, 1]) {
			const { opacity, moveX, moveY, scaleX, scaleY, turn } = lookAt(share);
			const values = [opacity, moveX, moveY, scaleX, scaleY, turn];
			expect(values.every(Number.isFinite), choice.name).toBe(true);
		}
		const { opacity, reveal } = lookAt(1);
		if (choice.effect.class === "exit") expect(opacity, choice.name).toBe(0);
		if (choice.effect.class === "entrance" && choice.name !== "Flash Once") {
			expect({ opacity, reveal }, choice.name).toEqual({ opacity: 1, reveal: null });
		}
	}
});

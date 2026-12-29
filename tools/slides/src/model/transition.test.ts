// @vitest-environment node
import { expect, it } from "vitest";
import { readTransition, withChoice, withTransition } from "./transition.ts";
import { usualChoice } from "./transition-gallery.ts";
import { element, findChild } from "./xml.ts";

const animated = element("p:sld", {}, [
	element("p:cSld"),
	element("p:clrMapOvr"),
	element("mc:AlternateContent", {}, [element("mc:Choice", {}, [element("p:timing")])]),
]);

it("writes a transition before the animation, with one of the standard for other readers", () => {
	const none = readTransition(animated);
	const root = withTransition(animated, withChoice(none, usualChoice("Honeycomb"), 4.4));
	expect(root.children.map((child) => typeof child !== "string" && child.name)).toEqual([
		"p:cSld",
		"p:clrMapOvr",
		"mc:AlternateContent",
		"mc:AlternateContent",
	]);
	const holder = findChild(root, "mc:AlternateContent");
	expect(findChild(holder, "mc:Choice/p:transition/p14:honeycomb")).toBeDefined();
	expect(findChild(holder, "mc:Fallback/p:transition/p:fade")).toBeDefined();
	expect(readTransition(root)).toMatchObject({ duration: 4.4, choice: { name: "Honeycomb" } });
	expect(withTransition(root, none)).toEqual(animated);
});

it("keeps when the slide goes on as its effect goes, and bounds what a file claims", () => {
	const attributes = { "p14:dur": 1e12, advClick: 0, advTm: 2000 };
	const root = element("p:sld", {}, [
		element("p:cSld"),
		element("p:transition", attributes, [element("p:push")]),
	]);
	const transition = readTransition(root);
	expect(transition).toMatchObject({ duration: 59, onMouseClick: false, after: 2 });
	const left = readTransition(withTransition(root, withChoice(transition, null, 0)));
	expect(left).toMatchObject({ effect: null, duration: 0, onMouseClick: false, after: 2 });
});

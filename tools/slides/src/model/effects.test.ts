// @vitest-environment node
import { expect, it } from "vitest";
import { effectsOf } from "./effects.ts";
import { parseXml } from "./parse-xml.ts";

/** An effect as a file holds it, on the object with the id `spid`. */
function effect(node: string, { spid = 4, delay = 0, preset = 'presetClass="entr"', target = "" }) {
	return `<p:par><p:cTn ${preset} nodeType="${node}"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst>
		<p:childTnLst><p:animEffect filter="fade"><p:cBhvr><p:cTn dur="500"/>
		<p:tgtEl><p:spTgt spid="${spid}">${target}</p:spTgt></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>`;
}

function slide(main: string, others = "") {
	const root = `<p:sld xmlns:p="p"><p:timing><p:tnLst><p:par><p:cTn nodeType="tmRoot"><p:childTnLst>
		<p:seq><p:cTn nodeType="mainSeq"><p:childTnLst>${main}</p:childTnLst></p:cTn></p:seq>${others}
		</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing></p:sld>`;
	return parseXml(new TextEncoder().encode(root));
}

it("reads when each effect of a slide starts, how long it lasts and what it is on", () => {
	const main = effect("clickEffect", {}) + effect("afterEffect", { spid: 5, delay: 250 });
	expect(effectsOf(slide(main))).toEqual([
		expect.objectContaining({ target: "4", start: "click", delay: 0, duration: 0.5, presetId: 0 }),
		expect.objectContaining({ target: "5", start: "after", delay: 0.25, trigger: null }),
	]);
});

it("reads the paragraphs that an effect is on, and the object whose click starts it", () => {
	const paragraph = '<p:txEl><p:pRg st="1" end="2"/></p:txEl>';
	const triggered = `<p:seq><p:cTn nodeType="interactiveSeq"><p:stCondLst><p:cond evt="onClick">
		<p:tgtEl><p:spTgt spid="9"/></p:tgtEl></p:cond></p:stCondLst>
		<p:childTnLst>${effect("clickEffect", { target: paragraph })}</p:childTnLst></p:cTn></p:seq>`;
	expect(effectsOf(slide("", triggered))).toEqual([
		expect.objectContaining({ target: "4", trigger: "9", paragraphs: { first: 1, last: 2 } }),
	]);
});

it("reads no effects from a slide without timing", () => {
	expect(effectsOf({ name: "p:sld", attributes: {}, children: [] })).toEqual([]);
});

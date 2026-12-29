// @vitest-environment node
import { expect, it } from "vitest";
import { borderStyle } from "./border-style.ts";

const white = { hex: "#FFFFFF", transparency: 0 };
const thin = { colour: white, gradient: null, width: 1, dash: "solid", compound: "sng" };

it("centres each border on the edge that two cells share", () => {
	const none = { ...thin, colour: null, width: 0 };
	const style = borderStyle({
		left: none,
		right: { ...thin, dash: "sysDot" },
		top: { ...thin, compound: "dbl", width: 3 },
		bottom: { ...thin, dash: "lgDashDot" },
	});
	expect(style).toEqual({
		inset: "-1.5px -0.5px -0.5px 0px",
		"border-left": "none",
		"border-right": "1px dotted #FFFFFF",
		"border-top": "3px double #FFFFFF",
		"border-bottom": "1px dashed #FFFFFF",
	});
});

it("shows gridlines where a cell has no border, and only there", () => {
	const none = { ...thin, colour: null, width: 0 };
	const style = borderStyle({ left: none, right: thin, top: none, bottom: thin }, "grey");
	expect(style).toMatchObject({
		inset: "-0.5px -0.5px -0.5px -0.5px",
		"border-left": "1px dashed grey",
		"border-right": "1px solid #FFFFFF",
	});
});

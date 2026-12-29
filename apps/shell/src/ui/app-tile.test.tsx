import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { AppTile } from "./app-tile.tsx";

let dispose = () => {};
afterEach(() => {
	dispose();
	document.body.replaceChildren();
});

it("shows the project's icon, and letters when there is none", () => {
	dispose = render(() => <AppTile name="PDF toolkit" project="pdf-toolkit" />, document.body);
	const image = document.querySelector<HTMLImageElement>(".app-tile > img");
	expect(image?.getAttribute("src")).toBe("/app-icons/pdf-toolkit.svg");
	expect(image?.alt).toBe("");
	image?.dispatchEvent(new Event("error"));
	expect(document.querySelector(".app-tile > img")).toBeNull();
	expect(document.querySelector(".app-tile__letters")?.textContent).toBe("Pt");
});

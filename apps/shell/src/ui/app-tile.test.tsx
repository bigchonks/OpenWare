import { render } from "solid-js/web";
import { afterEach, expect, it, vi } from "vitest";
import { stages } from "../services/progress.ts";
import { AppTile, StageNote } from "./app-tile.tsx";

let dispose = () => {};
afterEach(() => {
	dispose();
	document.body.replaceChildren();
	vi.restoreAllMocks();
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

it("has the app's stage on it, unless it is small or plain", () => {
	vi.spyOn(stages, "of").mockReturnValue("Beta");
	dispose = render(
		() => (
			<>
				<AppTile name="Slides" project="slides" />
				<AppTile name="Slides" project="slides" size="small" />
				<AppTile name="Slides" project="slides" plain />
				<StageNote project="slides" />
			</>
		),
		document.body,
	);
	const tiles = [...document.querySelectorAll(".app-tile")];
	expect(tiles.map((tile) => tile.textContent)).toEqual(["Beta", "", ""]);
	expect(document.querySelector(".visually-hidden")?.textContent).toBe("Beta version");
});

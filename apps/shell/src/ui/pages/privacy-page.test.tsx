import { render } from "solid-js/web";
import { expect, it } from "vitest";
import { PrivacyPage } from "./privacy-page.tsx";

it("says where to ask, and where to get or delete the data", () => {
	const root = document.createElement("div");
	const cleanUp = render(() => <PrivacyPage />, root);
	const links = [...root.querySelectorAll("a")].map((link) => link.getAttribute("href"));
	expect(links).toEqual(["/account", "mailto:openwareapp@googlegroups.com"]);
	cleanUp();
});

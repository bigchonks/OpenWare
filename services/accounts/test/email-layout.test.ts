import { expect, it } from "vitest";
import { emailHtml, emailText } from "../src/email-layout.ts";
import { emails } from "../src/mail.ts";

const SITE = "https://openware.test";
const from = { name: '<b onload="x">Ada', email: "ada@example.com" };
const document = {
	title: '<img src=x> "Trip" & more',
	tool: "slides",
	app: "Slides",
	role: "view" as const,
};
const address = `${SITE}/t/slides?session=1&shared=invite`;
const shared = emails.shared("grace@example.com", from, document, address);

it("shows what people wrote as text, never as part of the page", () => {
	const page = emailHtml(shared, SITE);
	expect(page).not.toMatch(/<b |<img src=x/);
	expect(page).toContain("&lt;img src=x&gt; &quot;Trip&quot; &amp; more");
	expect(page).toContain(`href="${address.replace("&", "&amp;")}"`);
	expect(page.match(/<img src="[^"]+"/g)).toEqual([
		`<img src="${SITE}/favicon.png"`,
		`<img src="${SITE}/app-icons/slides.png"`,
	]);
});

it("says the same in text alone", () => {
	const text = emailText(shared);
	for (const part of [document.title, "Slides", address, "ada@example.com", "grace@example.com"])
		expect(text).toContain(part);
	expect(emailText(emails.signUp("grace@example.com", "123456"))).toContain("\n\n123456\n\n");
});

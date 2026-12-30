import type { Email } from "./mail.ts";

// Mail programs ignore stylesheets and lay pages out with tables, so every style is on its element.

const FONT =
	"font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = "#1a1033";
const MUTED = "#6b6580";
const VIOLET = "#6652f0";

const escapeHtml = (text: string) =>
	text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");

const table = (style: string, cell: string, width = "100%") =>
	`<table role="presentation" width="${width}" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;${style}"><tr>${cell}</tr></table>`;

const paragraph = (text: string, style = `color:${INK};font-size:16px`) =>
	`<p style="margin:0 0 16px;line-height:1.55;${style}">${escapeHtml(text)}</p>`;

function brand(site: string): string {
	const logo = `<img src="${site}/favicon.png" width="36" height="36" alt="" style="display:block;border:0">`;
	const name = `<span style="color:${INK};font-size:20px;font-weight:700;letter-spacing:-0.3px">Openware</span>`;
	return table(
		"margin:0 auto 24px",
		`<td style="padding-right:10px">${logo}</td><td style="${FONT}">${name}</td>`,
		"auto",
	);
}

const code = (digits: string) =>
	table(
		"margin:8px 0 24px;background:#f1eeff;border-radius:12px",
		`<td align="center" style="padding:20px 12px;color:#4a2bd6;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:36px;font-weight:700;letter-spacing:8px;line-height:1.2">${escapeHtml(digits)}</td>`,
	);

/** The document or whatever else the email is about: its picture, name and one line. */
function subjectCard(card: NonNullable<Email["card"]>, site: string): string {
	const picture = `<img src="${site}${escapeHtml(card.icon)}" width="48" height="48" alt="" style="display:block;border:0">`;
	const words = [
		`<div style="color:${INK};font-size:17px;font-weight:600;line-height:1.35;word-break:break-word">${escapeHtml(card.title)}</div>`,
		`<div style="color:${MUTED};font-size:14px;line-height:1.5">${escapeHtml(card.detail)}</div>`,
	].join("");
	return table(
		"margin:8px 0 24px;background:#f8f7fc;border:1px solid #e6e2f3;border-radius:12px",
		`<td width="48" style="padding:16px 0 16px 16px">${picture}</td><td style="padding:16px;${FONT}">${words}</td>`,
	);
}

const button = ({ label, address }: NonNullable<Email["action"]>) =>
	table(
		"margin:0 0 24px",
		`<td align="center" bgcolor="${VIOLET}" style="background:${VIOLET};border-radius:10px"><a href="${escapeHtml(address)}" style="display:inline-block;padding:14px 28px;color:#ffffff;${FONT};font-size:16px;font-weight:600;line-height:1.25;text-decoration:none">${escapeHtml(label)}</a></td>`,
		"auto",
	);

/** An email as a page. `site` is where its pictures are. */
export function emailHtml(email: Email, site: string): string {
	const content = [
		`<h1 style="margin:0 0 16px;color:${INK};font-size:24px;font-weight:700;letter-spacing:-0.4px;line-height:1.3;word-break:break-word">${escapeHtml(email.heading)}</h1>`,
		...(email.code === undefined ? [] : [code(email.code)]),
		...email.lines.map((line) => paragraph(line)),
		...(email.card === undefined ? [] : [subjectCard(email.card, site)]),
		...(email.action === undefined ? [] : [button(email.action)]),
		...(email.note === undefined ? [] : [paragraph(email.note, `color:${MUTED};font-size:14px`)]),
	].join("");
	const card = table(
		"background:#ffffff;border:1px solid #e6e2f3;border-radius:16px",
		`<td style="padding:32px 28px 16px;${FONT}">${content}</td>`,
	);
	const foot = `<p style="margin:20px 0 0;color:${MUTED};font-size:13px;line-height:1.5;text-align:center;${FONT}">Openware, free apps that keep getting better<br><a href="${site}" style="color:${MUTED}">${escapeHtml(site.replace(/^https?:\/\//, ""))}</a></p>`;
	// What a mailbox shows beside the subject, which would be the brand's name otherwise.
	const preview = `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(email.lines[0] ?? "")}</div>`;
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${escapeHtml(email.subject)}</title></head><body style="margin:0;padding:0;background:#f1eff8">${preview}${table(
		"background:#f1eff8",
		`<td align="center" style="padding:32px 16px"><div style="max-width:520px;margin:0 auto;text-align:left">${brand(site)}${card}${foot}</div></td>`,
	)}</body></html>`;
}

/** An email for programs that show text alone. */
export const emailText = ({ heading, code, lines, card, action, note }: Email): string =>
	[
		heading,
		...(code === undefined ? [] : [code]),
		...lines,
		...(card === undefined ? [] : [`${card.title}\n${card.detail}`]),
		...(action === undefined ? [] : [`${action.label}: ${action.address}`]),
		...(note === undefined ? [] : [note]),
	].join("\n\n");

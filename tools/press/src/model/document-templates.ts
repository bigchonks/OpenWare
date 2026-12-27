import { t } from "../text.ts";

/** A paragraph of a template. Text in square brackets is there to be replaced. */
export interface TemplateParagraph {
	readonly kind: "paragraph";
	readonly text: string;
	/** The name of its style, or undefined for Normal. */
	readonly style?: "Title" | "Subtitle" | "Heading 1" | "Heading 2";
	/** What stands before the text in bold, a tab after it. */
	readonly label?: string;
	/** The list that it is an item of, together with the items beside it. */
	readonly list?: "bullets" | "numbers";
	readonly isCentred?: boolean;
	readonly hasLineBelow?: boolean;
}

/** A table of a template, by the texts of its rows. */
export interface TemplateTable {
	readonly kind: "table";
	readonly rows: readonly (readonly string[])[];
}

export type TemplateBlock = TemplateParagraph | TemplateTable;

/** What a new document from a template holds. */
export interface TemplateContent {
	readonly blocks: readonly TemplateBlock[];
	/** The columns that the text is in after its first paragraphs, below those on the same page. */
	readonly columns?: {
		readonly after: number;
		readonly count: number;
		/** Points. */
		readonly spacing: number;
	};
}

/** A template that Press has built in. */
interface DocumentTemplate {
	/** What the New Document dialog calls it. */
	name(): string;
	content(): TemplateContent;
}

type ParagraphLook = Omit<TemplateParagraph, "kind" | "text">;

function paragraph(text: string, look: ParagraphLook = {}): TemplateParagraph {
	return { kind: "paragraph", text, ...look };
}

function title(text: string): TemplateParagraph {
	return paragraph(text, { style: "Title" });
}

function subtitle(text: string): TemplateParagraph {
	return paragraph(text, { style: "Subtitle" });
}

/** A heading and the paragraph under it. */
function section(heading: string, text: string): TemplateParagraph[] {
	return [paragraph(heading, { style: "Heading 1" }), paragraph(text)];
}

function letter(): TemplateContent {
	const texts = [
		t("templates.your-name"),
		t("templates.your-address"),
		t("templates.date"),
		t("templates.recipient-name"),
		t("templates.recipient-address"),
		t("templates.dear"),
		t("templates.letter-text"),
		t("templates.sincerely"),
		t("templates.your-name"),
	];
	return { blocks: texts.map((text) => paragraph(text)) };
}

function report(): TemplateContent {
	const headings = [
		t("templates.summary"),
		t("templates.introduction"),
		t("templates.findings"),
		t("templates.conclusion"),
		t("templates.recommendations"),
	];
	return {
		blocks: [
			title(t("templates.report-title")),
			subtitle(t("templates.author-date")),
			...headings.flatMap((heading) => section(heading, t("templates.section-text"))),
		],
	};
}

function curriculumVitae(): TemplateContent {
	const skill = paragraph(t("templates.skill"), { list: "bullets" });
	return {
		blocks: [
			title(t("templates.your-name")),
			paragraph(t("templates.contact")),
			...section(t("templates.profile"), t("templates.about-you")),
			paragraph(t("templates.experience"), { style: "Heading 1" }),
			paragraph(t("templates.role"), { style: "Heading 2" }),
			paragraph(t("templates.what-you-did")),
			paragraph(t("templates.education"), { style: "Heading 1" }),
			paragraph(t("templates.qualification"), { style: "Heading 2" }),
			paragraph(t("templates.skills"), { style: "Heading 1" }),
			...[skill, skill, skill],
		],
	};
}

function memo(): TemplateContent {
	return {
		blocks: [
			title(t("templates.memo")),
			paragraph(t("templates.name"), { label: t("templates.to") }),
			paragraph(t("templates.name"), { label: t("templates.from") }),
			paragraph(t("templates.date"), { label: t("templates.date-label") }),
			paragraph(t("templates.subject"), {
				label: t("templates.subject-label"),
				hasLineBelow: true,
			}),
			paragraph(t("templates.memo-text")),
		],
	};
}

function agenda(): TemplateContent {
	const items = [
		t("templates.apologies"),
		t("templates.last-minutes"),
		t("templates.topic"),
		t("templates.other-business"),
	];
	return {
		blocks: [
			title(t("templates.agenda")),
			subtitle(t("templates.meeting-time-place")),
			...items.map((item) => paragraph(item, { list: "numbers" })),
			paragraph(t("templates.next-meeting")),
		],
	};
}

function minutes(): TemplateContent {
	const headers = [t("templates.action"), t("templates.owner"), t("templates.due")];
	const empty = headers.map(() => "");
	return {
		blocks: [
			title(t("templates.minutes")),
			subtitle(t("templates.meeting-place")),
			...section(t("templates.present"), t("templates.names")),
			...section(t("templates.discussion"), t("templates.discussion-text")),
			paragraph(t("templates.actions"), { style: "Heading 1" }),
			{ kind: "table", rows: [headers, empty, empty, empty] },
			paragraph(""),
		],
	};
}

function invoice(): TemplateContent {
	const headers = [
		t("templates.description"),
		t("templates.quantity"),
		t("templates.unit-price"),
		t("templates.amount"),
	];
	const [none, price] = [t("templates.no-quantity"), t("templates.no-amount")];
	const item = [t("templates.item"), none, price, price];
	const total = [t("templates.total"), "", "", price];
	return {
		blocks: [
			title(t("templates.invoice")),
			paragraph(t("templates.your-name-address")),
			paragraph(t("templates.invoice-number")),
			paragraph(t("templates.invoice-date")),
			paragraph(t("templates.bill-to")),
			{ kind: "table", rows: [headers, item, item, item, total] },
			paragraph(t("templates.payment-due")),
		],
	};
}

function newsletter(): TemplateContent {
	const article = section(t("templates.headline"), t("templates.story-text"));
	return {
		blocks: [
			{ ...title(t("templates.newsletter-title")), isCentred: true },
			{ ...subtitle(t("templates.issue-date")), isCentred: true },
			...[...article, ...article, ...article],
		],
		columns: { after: 2, count: 2, spacing: 36 },
	};
}

/** The templates by the names that the command takes. */
const TEMPLATES = {
	Letter: { name: () => t("templates.letter"), content: letter },
	Report: { name: () => t("templates.report"), content: report },
	CV: { name: () => t("templates.cv"), content: curriculumVitae },
	Memo: { name: () => t("templates.memo"), content: memo },
	Agenda: { name: () => t("templates.agenda"), content: agenda },
	Minutes: { name: () => t("templates.minutes"), content: minutes },
	Invoice: { name: () => t("templates.invoice"), content: invoice },
	Newsletter: { name: () => t("templates.newsletter"), content: newsletter },
} as const satisfies Readonly<Record<string, DocumentTemplate>>;

export type TemplateName = keyof typeof TEMPLATES;

/** The names of the templates in the order of the New Document dialog. */
export const TEMPLATE_NAMES = Object.keys(TEMPLATES) as readonly TemplateName[];

export function documentTemplate(name: TemplateName): DocumentTemplate {
	return TEMPLATES[name];
}

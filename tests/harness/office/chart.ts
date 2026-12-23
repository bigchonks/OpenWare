import { escapeXml, HEAD, NS, Package, tag } from "./package.ts";

// A clustered column chart of one series, its data in an embedded workbook, as the tests' files hold one.

export interface ChartSpec {
	readonly categories: readonly string[];
	readonly series: string;
	readonly values: readonly number[];
}

const cell = (reference: string, value: string | number) =>
	typeof value === "number"
		? tag("c", { r: reference }, tag("v", {}, String(value)))
		: tag("c", { r: reference, t: "inlineStr" }, tag("is", {}, tag("t", {}, escapeXml(value))));

/** The embedded workbook: the series name in B1, the categories in A2 down and the values in B2 down. */
export function workbook(chart: ChartSpec): Uint8Array {
	const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
	const rows = [
		tag("row", { r: 1 }, cell("B1", chart.series)),
		...chart.categories.map((category, index) =>
			tag(
				"row",
				{ r: index + 2 },
				cell(`A${index + 2}`, category),
				cell(`B${index + 2}`, chart.values[index] ?? 0),
			),
		),
	];
	const sheet = "application/vnd.openxmlformats-officedocument.spreadsheetml";
	const book = new Package();
	book.add(
		"xl/workbook.xml",
		`${sheet}.sheet.main+xml`,
		HEAD +
			tag(
				"workbook",
				{ xmlns: main, "xmlns:r": NS.r },
				tag("sheets", {}, tag("sheet", { name: "Sheet1", sheetId: 1, "r:id": "rId1" })),
			),
	);
	book.add(
		"xl/worksheets/sheet1.xml",
		`${sheet}.worksheet+xml`,
		HEAD + tag("worksheet", { xmlns: main }, tag("sheetData", {}, ...rows)),
	);
	book.relate("xl/workbook.xml", "worksheet", "xl/worksheets/sheet1.xml");
	book.relate("", "officeDocument", "xl/workbook.xml");
	return book.bytes();
}

const cache = (kind: "str" | "num", reference: string, values: readonly (string | number)[]) =>
	tag(
		`c:${kind}Ref`,
		{},
		tag("c:f", {}, reference),
		tag(
			`c:${kind}Cache`,
			{},
			...(kind === "num" ? [tag("c:formatCode", {}, "General")] : []),
			tag("c:ptCount", { val: values.length }),
			...values.map((value, idx) => tag("c:pt", { idx }, tag("c:v", {}, escapeXml(String(value))))),
		),
	);

function axis(kind: "cat" | "val", id: number, other: number): string {
	return tag(
		`c:${kind}Ax`,
		{},
		tag("c:axId", { val: id }),
		'<c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>',
		tag("c:axPos", { val: kind === "cat" ? "b" : "l" }),
		kind === "val" ? "<c:majorGridlines/>" : "",
		'<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>',
		tag("c:crossAx", { val: other }),
		'<c:crosses val="autoZero"/>',
		kind === "cat"
			? '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>'
			: '<c:crossBetween val="between"/>',
	);
}

/** A clustered column chart part whose one series refers to the embedded workbook's cells. */
export function chartXml(chart: ChartSpec, workbookRelationship: string): string {
	const last = chart.categories.length + 1;
	const series = tag(
		"c:ser",
		{},
		'<c:idx val="0"/><c:order val="0"/>',
		tag("c:tx", {}, cache("str", "Sheet1!$B$1", [chart.series])),
		'<c:invertIfNegative val="0"/>',
		tag("c:cat", {}, cache("str", `Sheet1!$A$2:$A$${last}`, chart.categories)),
		tag("c:val", {}, cache("num", `Sheet1!$B$2:$B$${last}`, chart.values)),
	);
	const bars = tag(
		"c:barChart",
		{},
		'<c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>',
		series,
		'<c:gapWidth val="219"/><c:overlap val="-27"/><c:axId val="1001"/><c:axId val="1002"/>',
	);
	return (
		HEAD +
		tag(
			"c:chartSpace",
			{ "xmlns:c": NS.c, "xmlns:a": NS.a, "xmlns:r": NS.r },
			'<c:date1904 val="0"/><c:roundedCorners val="0"/>',
			tag(
				"c:chart",
				{},
				'<c:autoTitleDeleted val="1"/>',
				tag(
					"c:plotArea",
					{},
					"<c:layout/>",
					bars,
					axis("cat", 1001, 1002),
					axis("val", 1002, 1001),
				),
				'<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>',
			),
			tag("c:externalData", { "r:id": workbookRelationship }, '<c:autoUpdate val="0"/>'),
		)
	);
}

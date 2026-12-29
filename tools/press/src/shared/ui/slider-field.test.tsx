import { render, screen } from "@solidjs/testing-library";
import { expect, test } from "vitest";
import { SliderField } from "./slider-field.tsx";

const slider = () => screen.getByRole<HTMLInputElement>("slider", { name: "Brightness" });

function show(value: number | null): void {
	render(() => (
		<SliderField
			label="Brightness"
			range={[-100, 100]}
			unit="%"
			value={value}
			onChange={() => undefined}
		/>
	));
}

test("The slider stands at nought for a value of nought", () => {
	show(0);
	expect(slider().value).toBe("0");
});

test("The slider stands at its start where values differ or none is typed", () => {
	show(null);
	expect(slider().value).toBe("-100");
});

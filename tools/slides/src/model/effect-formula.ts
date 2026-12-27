/** What the names in a formula stand for: the object's place and size as shares of the slide, and `$`, how far the effect has come. */
export type FormulaScope = Readonly<Record<string, number>>;

/** A value of an animation, which changes with where the object is and how far the effect has come. */
export type Formula = (scope: FormulaScope) => number;

/** Longer formulas, and those nested deeper, are refused: no effect needs them. */
const MAX_LENGTH = 1000;
const MAX_DEPTH = 40;

const TOKEN = /\s*(\d+\.?\d*(?:e[-+]?\d+)?|\.\d+(?:e[-+]?\d+)?|#?[a-z_][\w.]*|[$()+\-*/%^,])/iy;

const FUNCTIONS: Readonly<Record<string, (...values: number[]) => number>> = {
	abs: Math.abs,
	acos: Math.acos,
	asin: Math.asin,
	atan: Math.atan,
	ceil: Math.ceil,
	cos: Math.cos,
	deg: (value = 0) => (value * 180) / Math.PI,
	exp: Math.exp,
	floor: Math.floor,
	ln: Math.log,
	max: Math.max,
	min: Math.min,
	rad: (value = 0) => (value * Math.PI) / 180,
	sin: Math.sin,
	sqrt: Math.sqrt,
	tan: Math.tan,
};

const CONSTANTS: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };

const SUMS: Readonly<Record<string, (one: number, other: number) => number>> = {
	"+": (one, other) => one + other,
	"-": (one, other) => one - other,
};
const PRODUCTS: Readonly<Record<string, (one: number, other: number) => number>> = {
	"*": (one, other) => one * other,
	"/": (one, other) => one / other,
	"%": (one, other) => one % other,
};

/** The words and signs of a formula. Throws where it holds anything else. */
function tokensOf(text: string): string[] {
	const trimmed = text.trim();
	const tokens: string[] = [];
	TOKEN.lastIndex = 0;
	while (TOKEN.lastIndex < trimmed.length) {
		const token = TOKEN.exec(trimmed)?.[1];
		if (token === undefined) throw new Error("The formula holds a sign it cannot");
		tokens.push(token);
	}
	return tokens;
}

/** Reads a formula from its tokens, each kind of part by a method of its own. */
class FormulaReader {
	private at = 0;
	private depth = 0;
	private readonly tokens: readonly string[];

	constructor(tokens: readonly string[]) {
		this.tokens = tokens;
	}

	read(): Formula {
		const formula = this.sum();
		if (this.at < this.tokens.length) throw new Error("The formula goes on after its end");
		return formula;
	}

	private take(): string {
		const token = this.tokens[this.at];
		if (token === undefined) throw new Error("The formula ends too soon");
		this.at += 1;
		return token;
	}

	private expect(sign: string): void {
		if (this.take() !== sign) throw new Error(`The formula has no ${sign} where it needs one`);
	}

	/** Parts joined by the signs that `operations` has, from left to right. */
	private joined(
		operations: Readonly<Record<string, (one: number, other: number) => number>>,
		part: () => Formula,
	): Formula {
		let left = part();
		for (
			let operation = operations[this.tokens[this.at] ?? ""];
			operation !== undefined;
			operation = operations[this.tokens[this.at] ?? ""]
		) {
			this.at += 1;
			const [one, join, other] = [left, operation, part()];
			left = (scope) => join(one(scope), other(scope));
		}
		return left;
	}

	private sum(): Formula {
		this.depth += 1;
		if (this.depth > MAX_DEPTH) throw new Error("The formula is nested too deep");
		const sum = this.joined(SUMS, () => this.joined(PRODUCTS, () => this.signed()));
		this.depth -= 1;
		return sum;
	}

	private signed(): Formula {
		let sign = 1;
		while (this.tokens[this.at] === "-" || this.tokens[this.at] === "+") {
			if (this.take() === "-") sign = -sign;
		}
		const power = this.power();
		return (scope) => sign * power(scope);
	}

	private power(): Formula {
		const base = this.single();
		if (this.tokens[this.at] !== "^") return base;
		this.at += 1;
		const exponent = this.single();
		return (scope) => base(scope) ** exponent(scope);
	}

	private single(): Formula {
		const token = this.take();
		if (token === "(") {
			const inner = this.sum();
			this.expect(")");
			return inner;
		}
		const number = Number(token);
		if (!Number.isNaN(number)) return () => number;
		return this.tokens[this.at] === "(" ? this.call(token) : this.named(token);
	}

	private call(name: string): Formula {
		const apply = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined;
		if (apply === undefined) throw new Error("The formula calls a function there is not");
		this.expect("(");
		const values = [this.sum()];
		while (this.tokens[this.at] === ",") {
			this.at += 1;
			values.push(this.sum());
		}
		this.expect(")");
		return (scope) => apply(...values.map((value) => value(scope)));
	}

	private named(token: string): Formula {
		// #ppt_x and ppt_x both name the place that the object has on its slide.
		const name = token.replace("#", "");
		const constant = Object.hasOwn(CONSTANTS, name) ? CONSTANTS[name] : undefined;
		return (scope) => {
			if (constant !== undefined) return constant;
			return Object.hasOwn(scope, name) ? (scope[name] ?? Number.NaN) : Number.NaN;
		};
	}
}

/** The formula that a text such as 1+#ppt_h/2 gives, or undefined for one that is none. */
export function readFormula(text: string): Formula | undefined {
	if (text.length > MAX_LENGTH) return undefined;
	try {
		return new FormulaReader(tokensOf(text)).read();
	} catch {
		return undefined;
	}
}

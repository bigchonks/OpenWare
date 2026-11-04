"""Lexing of added lines into a normalised token stream."""

import re
from bisect import bisect_right
from collections.abc import Sequence
from dataclasses import dataclass
from enum import Enum
from pathlib import PurePosixPath

IDENT = "$id"
STRING = "$str"
NUMBER = "$num"

_TS_WORDS = """
    abstract any as async await bigint boolean break case catch class const continue debugger
    declare default delete do else enum export extends false finally for function get if
    implements import in infer instanceof interface keyof let namespace never new null number
    object of package private protected public readonly return satisfies set static string
    super switch symbol this throw true try type typeof undefined unique unknown var void
    while with yield
"""

_RUST_WORDS = """
    as async await break const continue crate dyn else enum extern false fn for if impl in let
    loop match mod move mut pub ref return self Self static struct super trait true type union
    unsafe use where while
"""

_OPERATOR_WORDS = """
    >>>= ... === !== **= <<= >>= &&= ||= ??= => == != <= >= && || ?? ?. ++ -- += -= *= /= %=
    &= |= ^= ** :: -> ..= ..
"""

TS_KEYWORDS = frozenset(_TS_WORDS.split())
RUST_KEYWORDS = frozenset(_RUST_WORDS.split())
_OPERATORS = sorted(_OPERATOR_WORDS.split(), key=len, reverse=True)
_PUNCT = "|".join(re.escape(op) for op in _OPERATORS) + r"|\S"
_BLOCK_COMMENT = r"/\*[\s\S]*?(?:\*/|\Z)"
_SEPARATORS = frozenset(",;")


class Language(Enum):
    TYPESCRIPT = "typescript"
    RUST = "rust"
    CSS = "css"


_PATTERNS = {
    Language.TYPESCRIPT: re.compile(
        rf"(?P<skip>\s+|//[^\n]*|{_BLOCK_COMMENT})"
        r"|(?P<str>`(?:\\[\s\S]|[^\\`])*`?|\"(?:\\.|[^\"\\\n])*\"?|'(?:\\.|[^'\\\n])*'?)"
        r"|(?P<num>\d\w*(?:\.\d\w*)?|\.\d\w*)"
        r"|(?P<id>(?:[^\W\d]|\$)[\w$]*)"
        rf"|(?P<punct>{_PUNCT})"
    ),
    Language.RUST: re.compile(
        rf"(?P<skip>\s+|//[^\n]*|{_BLOCK_COMMENT})"
        r"|(?P<str>b?r(?P<hashes>#*)\"[\s\S]*?(?:\"(?P=hashes)|\Z)"
        r"|b?\"(?:\\[\s\S]|[^\"\\])*\"?|b?'(?:\\[^'\n]*|[^'\\\n])')"
        r"|(?P<lifetime>'[^\W\d]\w*)"
        r"|(?P<num>\d\w*(?:\.\d\w*)?)"
        r"|(?P<id>[^\W\d]\w*)"
        rf"|(?P<punct>{_PUNCT})"
    ),
    Language.CSS: re.compile(
        rf"(?P<skip>\s+|{_BLOCK_COMMENT})"
        r"|(?P<str>\"(?:\\.|[^\"\\\n])*\"?|'(?:\\.|[^'\\\n])*'?)"
        r"|(?P<num>\d[\w%]*(?:\.\d[\w%]*)?|\.\d[\w%]*)"
        r"|(?P<id>--[\w-]*|-?[^\W\d][\w-]*)"
        r"|(?P<punct>\S)"
    ),
}


@dataclass(frozen=True, slots=True)
class Token:
    kind: str
    raw: str
    line: int


def language_of(path: str) -> Language:
    """Picks the lexer for a repository path by its extension."""
    suffix = PurePosixPath(path).suffix.lower()
    if suffix == ".rs":
        return Language.RUST
    if suffix in {".css", ".scss"}:
        return Language.CSS
    return Language.TYPESCRIPT


def tokenize(path: str, lines: Sequence[tuple[int, str]]) -> list[Token]:
    """Normalised tokens of a file's added lines, without imports, `,` and `;`."""
    language = language_of(path)
    ordered = sorted(lines)
    text = "\n".join(line for _, line in ordered)
    starts = [0]
    for _, content in ordered[:-1]:
        starts.append(starts[-1] + len(content) + 1)
    numbers = [number for number, _ in ordered]

    tokens: list[Token] = []
    for match in _PATTERNS[language].finditer(text):
        group = match.lastgroup
        if group == "skip" or group is None:
            continue
        raw = match.group()
        line = numbers[bisect_right(starts, match.start()) - 1]
        tokens.append(Token(_kind(language, group, raw, tokens), raw, line))
    return _drop_separators(_drop_imports(tokens, language))


def _kind(language: Language, group: str, raw: str, previous: list[Token]) -> str:
    if group == "str":
        return STRING
    if group == "num":
        return NUMBER
    if group == "lifetime":
        return IDENT
    if group == "punct":
        return raw
    if language is Language.CSS:
        after_selector = bool(previous) and previous[-1].raw in {".", "#"}
        return IDENT if raw.startswith("--") or after_selector else raw.lower()
    keywords = RUST_KEYWORDS if language is Language.RUST else TS_KEYWORDS
    return raw if raw in keywords else IDENT


def _drop_imports(tokens: list[Token], language: Language) -> list[Token]:
    kept: list[Token] = []
    index = 0
    while index < len(tokens):
        starts_line = index == 0 or tokens[index - 1].line != tokens[index].line
        end = _import_end(tokens, index, language) if starts_line else None
        if end is None:
            kept.append(tokens[index])
            index += 1
        else:
            index = end
    return kept


def _import_end(tokens: list[Token], start: int, language: Language) -> int | None:
    def raw(at: int) -> str:
        return tokens[at].raw if at < len(tokens) else ""

    if language is Language.RUST:
        at = start
        if raw(at) == "pub":
            at += 1
            if raw(at) == "(":
                while at < len(tokens) and raw(at) != ")":
                    at += 1
                at += 1
        return _statement_end(tokens, start) if raw(at) == "use" else None
    if language is not Language.TYPESCRIPT:
        return None
    if raw(start) == "import" and raw(start + 1) not in {"(", "."}:
        return _statement_end(tokens, start)
    if raw(start) != "export":
        return None
    at = start + 2 if raw(start + 1) == "type" else start + 1
    if raw(at) not in {"{", "*"}:
        return None
    end = _statement_end(tokens, start)
    reexport = any(
        tokens[i].raw == "from" and tokens[i + 1].kind == STRING for i in range(at, end - 1)
    )
    return end if reexport else None


def _statement_end(tokens: list[Token], start: int) -> int:
    for at in range(start, len(tokens)):
        token = tokens[at]
        if token.kind == ";":
            return at + 1
        line_ends = at + 1 == len(tokens) or tokens[at + 1].line != token.line
        if token.kind == STRING and line_ends:
            return at + 1
    first_line = tokens[start].line
    return next(
        (at for at in range(start, len(tokens)) if tokens[at].line != first_line), len(tokens)
    )


def _drop_separators(tokens: list[Token]) -> list[Token]:
    return [token for token in tokens if token.kind not in _SEPARATORS]

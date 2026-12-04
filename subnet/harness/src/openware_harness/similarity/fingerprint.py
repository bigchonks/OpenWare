"""Winnowed k-gram fingerprints of added lines and the similarity between submissions."""

from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from hashlib import blake2b

from openware_harness.similarity.tokens import tokenize

K = 12
W = 4
MIN_LINE_TOKENS = 3

AddedLines = Mapping[str, Sequence[tuple[int, str]]]


@dataclass(frozen=True, slots=True)
class Fingerprints:
    """Counted added lines, keyed by (path, line number), with the fingerprints covering each."""

    lines: Mapping[tuple[str, int], frozenset[int]]
    hashes: frozenset[int] = field(init=False)

    def __post_init__(self) -> None:
        object.__setattr__(self, "hashes", frozenset[int]().union(*self.lines.values()))


def fingerprint(added: AddedLines, exclude: frozenset[int] = frozenset()) -> Fingerprints:
    """Fingerprints a patch's added lines; `exclude` drops fingerprints of code already on main."""
    lines: dict[tuple[str, int], frozenset[int]] = {}
    for path in sorted(added):
        for line, hashes in _file_coverage(path, added[path]).items():
            remaining = hashes - exclude
            if remaining or not hashes:
                lines[(path, line)] = remaining
    return Fingerprints(lines)


def similarity(submission: Fingerprints, other: frozenset[int]) -> float:
    """Share of the submission's counted lines covered by a fingerprint that is also in `other`."""
    if not submission.lines:
        return 0.0
    hits = sum(1 for hashes in submission.lines.values() if not hashes.isdisjoint(other))
    return hits / len(submission.lines)


def _file_coverage(path: str, added: Sequence[tuple[int, str]]) -> dict[int, frozenset[int]]:
    tokens = tokenize(path, added)
    per_line = Counter(token.line for token in tokens)
    coverage: dict[int, set[int]] = {
        line: set() for line, count in per_line.items() if count >= MIN_LINE_TOKENS
    }
    kinds = [token.kind for token in tokens]
    grams = [_hash(kinds[i : i + K]) for i in range(len(kinds) - K + 1)]
    for position in _winnow(grams):
        for token in tokens[position : position + K]:
            if token.line in coverage:
                coverage[token.line].add(grams[position])
    return {line: frozenset(hashes) for line, hashes in coverage.items()}


def _hash(gram: list[str]) -> int:
    digest = blake2b("\x1f".join(gram).encode(), digest_size=8).digest()
    return int.from_bytes(digest, "big") >> 1


def _winnow(grams: list[int]) -> set[int]:
    selected: set[int] = set()
    for start in range(max(1, len(grams) - W + 1)):
        window = range(start, min(start + W, len(grams)))
        if window:
            selected.add(min(window, key=lambda i: (grams[i], -i)))
    return selected

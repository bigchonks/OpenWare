import pytest

from openware_harness.patch import check_paths, check_safety, check_text, parse_patch
from openware_shared.errors import ErrorCode, HarnessError

PATCH = """diff --git a/tools/t/src/a.ts b/tools/t/src/a.ts
index 1111111..2222222 100644
--- a/tools/t/src/a.ts
+++ b/tools/t/src/a.ts
@@ -1,3 +1,4 @@
 const a = 1;
-const b = 2;
+const b = 3;
+const c = 4;
 const d = 5;
diff --git a/tools/t/src/new.ts b/tools/t/src/new.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/tools/t/src/new.ts
@@ -0,0 +1,2 @@
+export const x = 1;
+export const y = 2;
"""


def test_reads_files_and_added_lines() -> None:
    patch = parse_patch(PATCH)
    assert patch.touched_paths == ["tools/t/src/a.ts", "tools/t/src/new.ts"]
    assert patch.added_by_file()["tools/t/src/a.ts"] == [(2, "const b = 3;"), (3, "const c = 4;")]
    assert patch.file("tools/t/src/new.ts").status == "added"  # type: ignore[union-attr]
    assert (patch.added_lines, patch.deleted_lines, patch.changed_lines) == (4, 1, 5)


@pytest.mark.parametrize(
    ("header", "message"),
    [
        ("new file mode 120000", "symlink"),
        ("new file mode 160000", "submodule"),
        ("new file mode 100755", "mode 100755"),
    ],
)
def test_rejects_unsafe_modes(header: str, message: str) -> None:
    text = f"diff --git a/tools/t/x b/tools/t/x\n{header}\n--- /dev/null\n+++ b/tools/t/x\n@@ -0,0 +1 @@\n+x\n"
    with pytest.raises(HarnessError, match=message) as error:
        check_safety(parse_patch(text))
    assert error.value.code is ErrorCode.MINER_PATCH_UNSAFE


def test_rejects_binary_changes() -> None:
    text = "diff --git a/tools/t/x.png b/tools/t/x.png\nnew file mode 100644\nBinary files /dev/null and b/tools/t/x.png differ\n"
    with pytest.raises(HarnessError, match="binary"):
        check_safety(parse_patch(text))


@pytest.mark.parametrize(
    "line",
    ["copy from a", "copy to b", "rename from a", "rename to b", "rename old a", "rename new b", "GIT binary patch", "Binary files a and b differ"],
)  # fmt: skip
def test_rejects_what_makes_a_large_change_from_a_small_patch(line: str) -> None:
    with pytest.raises(HarnessError) as error:
        check_text(f"{PATCH}{line}\n")
    assert error.value.code is ErrorCode.MINER_PATCH_UNSAFE
    for content in (f"+{line}", f"-{line}", f" {line}"):
        check_text(f"{PATCH}{content}\n")


@pytest.mark.parametrize("name", ["x b/tools/t/y.ts", "a b.ts", "a\nb.ts", "é.ts", "a\\b.ts", 'a"b.ts', "a\x00.ts", "a.ts "])  # fmt: skip
def test_rejects_file_names_that_can_be_read_in_two_ways(name: str) -> None:
    with pytest.raises(HarnessError) as error:
        check_paths(["tools/t/src/a.ts", f"tools/t/{name}"])
    assert error.value.code is ErrorCode.MINER_PATCH_UNSAFE
    check_paths(["tools/t/src/a-b_c.test.ts", "tools/t/.cargo/config.toml", "tools/t/@x/y.ts"])


def test_rejects_text_without_headers() -> None:
    with pytest.raises(HarnessError) as error:
        parse_patch("just some text\n")
    assert error.value.code is ErrorCode.MINER_PATCH_INVALID


FAKE_HEADER = (
    "diff --git a/tools/t/src/a.test.ts b/tools/t/src/a.test.ts{sep}"
    "--- a/tools/t/src/a.test.ts{sep}+++ b/tools/t/src/a.test.ts{sep}@@ -0,0 +1 @@{sep}+hidden"
)


@pytest.mark.parametrize("separator", ["\r", "\x0b", "\x0c", "\x1c", "\x1d", "\x1e", "\x85", "\u2028", "\u2029"])  # fmt: skip
def test_only_a_line_feed_ends_a_line_of_file_content(separator: str) -> None:
    injected = "+// comment" + separator + FAKE_HEADER.format(sep=separator)
    text = (
        "diff --git a/tools/t/src/a.ts b/tools/t/src/a.ts\n"
        "--- a/tools/t/src/a.ts\n+++ b/tools/t/src/a.ts\n@@ -1 +1,3 @@\n const a = 1;\n"
        f"{injected}\n+const copied = 2;\n"
    )
    patch = parse_patch(text)
    assert patch.touched_paths == ["tools/t/src/a.ts"]
    assert patch.added_by_file() == {
        "tools/t/src/a.ts": [(2, injected[1:]), (3, "const copied = 2;")]
    }


def test_a_patch_with_windows_line_endings_reads_the_same() -> None:
    patch = parse_patch(PATCH.replace("\n", "\r\n"))
    assert patch.touched_paths == ["tools/t/src/a.ts", "tools/t/src/new.ts"]
    assert patch.added_by_file()["tools/t/src/a.ts"] == [(2, "const b = 3;"), (3, "const c = 4;")]
    assert patch.file("tools/t/src/new.ts").status == "added"  # type: ignore[union-attr]
    assert (patch.added_lines, patch.deleted_lines) == (4, 1)

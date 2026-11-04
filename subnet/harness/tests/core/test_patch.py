import pytest

from suite_harness.patch import check_safety, parse_patch
from suite_shared.errors import ErrorCode, HarnessError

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


def test_rejects_text_without_headers() -> None:
    with pytest.raises(HarnessError) as error:
        parse_patch("just some text\n")
    assert error.value.code is ErrorCode.MINER_PATCH_INVALID

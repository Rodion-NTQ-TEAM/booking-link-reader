"""Read real downloads independently of the JS writer. Run after npm run exports."""
import csv
from pathlib import Path
from zipfile import ZipFile

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1] / "dist" / "checks"
CAMPAIGNS = ['00042', 'Зима; "A" & +', '=1+2', '-10', '@name']


def verify(name):
    english = name == "english"
    named = name == "named"
    expected = (["Summary", "Details", "Sites", "Campaigns", "Issues"] if english else
                ["Сводка", "Строки", "Сайты", "Кампании", "Замечания"])
    status = (["Error", "Check", "No issues"] if english else
              ["Ошибка", "Проверить", "Без замечаний"])
    path = ROOT / (name + ".xlsx")
    with ZipFile(path) as archive:
        assert archive.testzip() is None
        xml = b"".join(archive.read(k) for k in archive.namelist()).decode()
    with path.with_suffix(".csv").open(encoding="utf-8-sig", newline="") as stream:
        actual = list(csv.reader(stream, delimiter=";"))
    text = xml + str(actual)
    assert "PRIVATE" not in text and "https://private.example" not in text
    if not named:
        assert all(marker not in text for marker in ["private.example", "Зима", "00042", "@name"])
    book = load_workbook(path)
    assert book.sheetnames == expected
    for sheet in book:
        assert sheet.freeze_panes == "A2" and sheet.auto_filter.ref
        assert all(cell.data_type != "f" for row in sheet for cell in row)
    summary, details, sites, campaigns, issues = [list(sheet.values) for sheet in book]
    book.close()
    assert summary[1] == (1000, 200, 200, 600, 500)
    assert len(details) == len(actual) == 1001 and list(details[0]) == actual[0]
    assert sites[1][1:] == summary[1]
    assert len(campaigns) == 6 and all(row[1] == 200 for row in campaigns[1:])
    assert {row[0].split()[0]: row[1] for row in issues[1:]} == {
        "[DATE_INVALID]": 200, "[AGE_COUNT]": 200
    }
    for i, row in enumerate(details[1:]):
        assert row[0] == i + 2 and row[3] == status[min(i % 5, 2)]
        assert row[4] == (i - 498 if i >= 500 else "")
        if named:
            assert row[1] == "private.example" and row[2] == CAMPAIGNS[i % 5]
        fields = [str(value) for value in row]
        if fields[2].startswith(("=", "+", "-", "@")):
            fields[2] = "'" + fields[2]
        assert fields == actual[i + 1], (name, i + 2)
    print(name, "verified all 1000 rows and five worksheets")


def verify_registries():
    url = "https://private.example/?adults=2&nights=3"
    with (ROOT / "diff.csv").open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.reader(stream, delimiter=";"))
    assert len(rows) == 10001
    with ZipFile(ROOT / "diff.xlsx") as archive:
        raw = b"".join(archive.read(k) for k in archive.namelist()).decode()
    assert all(value not in raw + str(rows) for value in ["PRIVATE", "private.example", "=1+2", "000001"])
    book = load_workbook(ROOT / "diff.xlsx", read_only=True)
    summary, details = book.worksheets
    assert list(summary.values)[1] == (10000, 0, 0, 0, 0, 0)
    for i, row in enumerate(details.values):
        assert [str(v or "") for v in row] == rows[i]
        if i:
            assert row[:3] == (i + 1, 10003 - i if i < 10000 else 2, "Изменены")
            assert row[4:6] == ("Промокод", "Промокод")
    assert i == 10000
    book.close()
    for name in ["copy", "filtered-copy"]:
        book = load_workbook(ROOT / (name + ".xlsx"), read_only=True)
        assert book.sheetnames == ["Копия"]
        for i, row in enumerate(book.active.rows):
            assert all(cell.data_type != "f" for cell in row)
            if not i:
                assert [v.value for v in row] == ["URL", "ID", "Comment"]
                continue
            num = 10000 - i
            restored = name == "copy" or num == 1
            assert row[0].value == url + (f"&promo-code-plain=PRIVATE{num}" if restored else "")
            assert row[1].value == f"{num:06}"
            assert row[2].value == (" line 1\nline 2 " if i == 1 else "=1+2")
        assert i == 10000
        book.close()
    print("Verified 10,000 diff rows in CSV and Excel and both 10,000-row copies")


if __name__ == "__main__":
    for sample in ["private", "named", "english"]:
        verify(sample)
    verify_registries()

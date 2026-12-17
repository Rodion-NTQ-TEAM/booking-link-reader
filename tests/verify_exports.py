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


if __name__ == "__main__":
    for sample in ["private", "named", "english"]:
        verify(sample)

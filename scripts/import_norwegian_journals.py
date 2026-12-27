"""Extract journal names and the 2026 levels from HK-dir's journal CSV."""
import csv
import sys
from pathlib import Path

SOURCE = "https://kanalregister.hkdir.no/publiseringskanaler/csvliste/tidsskrift?request_locale=en"
DESTINATION = Path(__file__).resolve().parents[1] / "src/utils/norwegianJournals2026.tsv"


def build(path):
    rows = []
    with path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source, delimiter=";"):
            if row["Conference Proceedings"] != "0" or row["Series"] != "0":
                continue
            level = row["Level 2026"]
            if level not in ("1", "2"):
                continue
            titles = [" ".join(row[field].split()) for field in ("Original Title", "International Title")]
            names = list(dict.fromkeys(title for title in titles if title))
            if names:
                rows.append("\t".join([row["journal_id"], level, *names]))
    if len(rows) < 20000:
        raise ValueError("Check the official list, selected level year and file format")
    lines = [
        "# Norwegian Register for Scientific Journals, Series and Publishers, HK-dir (CC BY 4.0)",
        "# " + SOURCE,
        "# https://creativecommons.org/licenses/by/4.0/",
        "# Extracted journal IDs, 2026 levels 1 and 2, original and distinct international titles.",
        *rows,
    ]
    DESTINATION.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(len(rows), "journals")


if __name__ == "__main__":
    build(Path(sys.argv[1]))

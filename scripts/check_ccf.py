"""Compare the CCF 2026 directory against a local official PDF. Requires pdfplumber.

Download the attachment from
https://www.ccf.org.cn/Academic_Evaluation/By_category/2026-03-31/870181.shtml
and run python scripts/check_ccf.py <file.pdf>. No documents are uploaded.
"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re

import pdfplumber

CATALOG = Path(__file__).resolve().parents[1] / "src/utils/ccf2026Data.ts"


def key(value):
    # Ignore former titles in parentheses, punctuation, line breaks and spacing.
    title = (value or "").split("（原")[0]
    return re.sub(r"[^\w]", "", title.lower().replace("&", "and"))


def record(grade, abbreviation, title, kind):
    return grade, key(abbreviation), key(title), kind


def official_rows(path):
    kind = grade = None
    with pdfplumber.open(path) as doc:
        for page in doc.pages:
            for table in page.find_tables():
                # A continued table can start mid-section on the next page.
                top = table.bbox[1]
                header = page.crop((0, 0, page.width, top)).extract_text() if top else ""
                grades = re.findall(r"([ABC])\s*类", header)
                if grades:
                    grade = grades[-1]
                for row in table.extract():
                    if row[0] == "序号":
                        kind = {"会议简称": "c", "期刊简称": "j"}[row[1]]
                        continue
                    if not (kind and grade and (row[0] or "").isdigit() and row[2]):
                        raise ValueError(f"Check the table on page {page.page_number}")
                    _, abbreviation, title, *_ = row
                    if abbreviation == "Euro-Par":
                        # The publisher crosses the cell boundary on page 7.
                        title = title.removesuffix("Springer")
                    yield record(grade, abbreviation, title, kind)


def check(path):
    print("PDF SHA-256", sha256(path.read_bytes()).hexdigest())
    rows = list(official_rows(path))
    expected = set(rows)
    source = CATALOG.read_text(encoding="utf-8").splitlines()
    local = [record(*json.loads(line.strip().rstrip(","))) for line in source
             if line.strip().startswith('["')]
    actual = set(local)
    print(f"{len(rows)} PDF rows, {len(expected)} unique entries, {len(local)} local entries")
    print(dict(sorted(Counter(grade + kind for grade, _, _, kind in actual).items())))
    for diff, label in [(expected - actual, "Missing"), (actual - expected, "Unexpected")]:
        for entry in sorted(diff):
            print(label, entry)
    if actual != expected or len(local) != len(actual) or not expected:
        raise SystemExit("CCF catalog mismatch")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    check(parser.parse_args().pdf)

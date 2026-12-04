#!/usr/bin/env python3
"""Display versioned SADE evaluation reports using only the Python standard library."""

import argparse
import json
from pathlib import Path


def percent(value):
    return "—" if value is None else f"{value:.1%}"


def print_report(path, by_category):
    report = json.loads(path.read_text(encoding="utf-8"))
    if report.get("schema") != 1:
        raise ValueError("Desteklenmeyen rapor sürümü.")
    stats = report["summary"]
    contradiction = stats["contradiction"]
    print(f"{report['dataset']} · {report['scope']} · {report['mode']} · {report['model'] or 'çevrimdışı'}")
    print(f"  Geçen {stats['passed']}/{stats['total']} | başarısız {stats['failed']} | "
          f"hizmet yanıtı yok {stats['unavailable']} | yerel yedek {stats['localFallbacks']}")
    print(f"  Değerlendirilen graf {stats['graphEvaluated']} | doğru graf {stats['graphExact']}")
    print("  Çelişki precision / recall / F1 / yanlış pozitif oranı",
          " / ".join(percent(contradiction[key]) for key in ("precision", "recall", "f1", "falsePositiveRate")))
    for diagnostic, value in sorted(stats["providerErrors"].items()):
        print(f"  Sağlayıcı/istemci sonucu {diagnostic} · {value}")
    if by_category:
        for category, outcome in sorted(stats["byCategory"].items()):
            print(f"  {category} · {outcome['passed']}/{outcome['total']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reports", type=Path, nargs="+")
    parser.add_argument("--by-category", action="store_true", help="Kategori başına geçen vaka sayısını göster.")
    args = parser.parse_args()
    for path in args.reports:
        try:
            print_report(path, args.by_category)
        except (OSError, ValueError, TypeError, KeyError) as error:
            parser.exit(1, f"{path}: {error}\n")


if __name__ == "__main__":
    main()

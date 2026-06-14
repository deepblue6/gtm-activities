"""
Bulk Search Runner

Put your search queries in queries.txt (one per line), then run:
    python3 search-list.py

Results are saved to results.json
"""

import json
import os
import sys
import time

from search import search

QUERIES_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "queries.txt")
OUTPUT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results.json")


def load_queries():
    if not os.path.exists(QUERIES_FILE):
        print("\nMissing queries.txt!\n")
        print("Create it with one search query per line:")
        print('  "VP of Sales" AND "SaaS"')
        print('  site:linkedin.com/in "head of growth" "series A"')
        print('  "CEO" "fintech" "San Francisco"\n')
        sys.exit(1)

    queries = []
    with open(QUERIES_FILE) as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#"):
                queries.append(line)

    if not queries:
        print("queries.txt is empty — add search queries (one per line)")
        sys.exit(1)

    return queries


def main():
    queries = load_queries()
    print(f"\nLoaded {len(queries)} queries from queries.txt\n")

    all_results = []
    for i, query in enumerate(queries, 1):
        print(f"  [{i}/{len(queries)}] {query[:60]}...", end=" ", flush=True)

        try:
            data = search(query)
            count = len(data.get("results", []))
            status = "CACHED" if data.get("cached") else "LIVE"
            print(f"-> {count} results ({status})")
            all_results.append(data)
        except Exception as e:
            print(f"-> ERROR: {e}")
            all_results.append({"query": query, "error": str(e), "results": []})

        # Small delay between queries to avoid overwhelming
        if not data.get("cached"):
            time.sleep(1)

    # Save all results
    with open(OUTPUT_FILE, "w") as f:
        json.dump(all_results, f, indent=2)

    total_results = sum(len(r.get("results", [])) for r in all_results)
    print(f"\nDone! {total_results} total results from {len(queries)} queries")
    print(f"Saved to {OUTPUT_FILE}\n")


if __name__ == "__main__":
    main()

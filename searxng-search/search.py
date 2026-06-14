"""
Local SERP API — SearXNG handles proxy rotation internally.

First run:  python3 setup.py
Then:       python3 search.py
"""

import httpx
import time
import json
import random
import hashlib
import os

SEARXNG = "http://localhost:8080"

# ── Cache (file-based, zero dependencies) ────────────────
CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache")
CACHE_TTL = 3600  # 1 hour
os.makedirs(CACHE_DIR, exist_ok=True)


def cache_key(query):
    return hashlib.md5(query.lower().strip().encode()).hexdigest()


def get_cached(query):
    path = os.path.join(CACHE_DIR, cache_key(query) + ".json")
    if not os.path.exists(path):
        return None
    try:
        with open(path) as f:
            entry = json.load(f)
        if time.time() - entry["ts"] > CACHE_TTL:
            os.remove(path)
            return None
        entry["data"]["cached"] = True
        return entry["data"]
    except Exception:
        return None


def set_cache(query, data):
    path = os.path.join(CACHE_DIR, cache_key(query) + ".json")
    with open(path, "w") as f:
        json.dump({"ts": time.time(), "data": data}, f)


# ── Search ───────────────────────────────────────────────
def search(query, num=10, lang="en", page=1, use_cache=True):
    if use_cache:
        cached = get_cached(query)
        if cached:
            return cached

    time.sleep(random.uniform(0.5, 1.0))

    start = time.time()
    resp = httpx.get(
        f"{SEARXNG}/search",
        params={
            "q": query,
            "format": "json",
            "categories": "general",
            "language": lang,
            "pageno": page,
        },
        timeout=15.0,
    )
    resp.raise_for_status()
    raw = resp.json()
    elapsed = round(time.time() - start, 3)

    results = []
    for i, r in enumerate(raw.get("results", [])[:num]):
        results.append({
            "position": i + 1,
            "title": r.get("title", ""),
            "link": r.get("url", ""),
            "snippet": r.get("content", ""),
            "engine": r.get("engine", ""),
        })

    data = {
        "query": query,
        "time": elapsed,
        "results": results,
        "answers": raw.get("answers", []),
        "suggestions": raw.get("suggestions", []),
        "cached": False,
    }

    if use_cache:
        set_cache(query, data)

    return data


# ── Run ──────────────────────────────────────────────────
if __name__ == "__main__":
    q = input("\nSearch: ").strip() or "elon musk"
    print()

    try:
        data = search(q)
    except httpx.ConnectError:
        print("SearXNG not running. Run setup first:\n")
        print("    python3 setup.py\n")
        exit(1)
    except httpx.HTTPStatusError as e:
        print(f"SearXNG error: {e}")
        print("   Try: docker logs searxng")
        exit(1)

    status = "CACHED" if data.get("cached") else "LIVE"
    print(f"{len(data['results'])} results in {data['time']}s ({status})\n")

    for r in data["results"]:
        print(f"  [{r['position']}] {r['title']}")
        print(f"      {r['link']}")
        print(f"      {r['snippet'][:120]}")
        print()

    if data["suggestions"]:
        print(f"  Related: {data['suggestions'][:5]}")

    with open("results.json", "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n  Saved to results.json\n")

# gtm-activities

Two self-hosted tools for high-throughput web data collection — no third-party API keys needed, just proxies.

---

## 1. Website Crawler (Firecrawl alternative)

Dual-tier HTTP server that extracts text content from any website at ~500 req/min throughput.

**Architecture:**
- **Tier 1 (fast path):** TLS fingerprint impersonation (Chrome 133) via `tlsclientwrapper` + `cheerio` HTML parsing — sub-second per request
- **Tier 2 (fallback):** Warm pool of 15 headless Camoufox (Firefox) browsers for Cloudflare-protected / JS-rendered pages
- In-memory cache (20k entries), automatic browser recycling, bounded job queue

### Setup

```bash
cd website-crawler

# 1. Install dependencies
npm install

# 2. Install Camoufox browser binary
npx camoufox fetch

# 3. Add your proxies (one per line: ip:port:user:pass)
cp proxies.txt.example proxies.txt
# Edit proxies.txt with your residential/datacenter proxies

# 4. Run
API_KEY=your-secret-key node server.js
```

### Usage

```bash
curl -X POST http://localhost:9004/scrape-website \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-secret-key" \
  -d '{"url": "https://example.com"}'
```

**Response (200):** Content extracted successfully
```json
{
  "content": "extracted text...",
  "domain": "example.com",
  "method": "tls-client",
  "fetched_at": "2024-01-01T00:00:00.000Z"
}
```

**Response (202):** Queued for browser tier (retry after `retry_after_ms`)
```json
{
  "status": "pending",
  "queue": "queued",
  "domain": "example.com",
  "retry_after_ms": 8000
}
```

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | 9004 | Server port |
| `API_KEY` | changeme | Auth key for requests |
| `MAX_BROWSERS` | 15 | Warm browser pool size |
| `TLS_THREADS` | 32 | TLS worker thread count |
| `BROWSER_RECYCLE` | 40 | Jobs before browser restart |
| `QUEUE_MAX` | 1000 | Max browser queue depth |
| `CACHE_TTL_MS` | 86400000 | Cache TTL (24h) |

---

## 2. SearXNG Search (Google SERP alternative)

Self-hosted Google search API using SearXNG with proxy rotation — unlimited searches, no API costs.

**Features:**
- Aggregates results from Google, Brave, DuckDuckGo, Bing, Qwant, Startpage, Mojeek
- Built-in proxy rotation (SearXNG handles it natively)
- File-based response cache (1h TTL)
- Python client with JSON API

### Setup

```bash
cd searxng-search

# 1. Install Python deps
pip install httpx

# 2. Add your proxies (one per line: http://user:pass@ip:port)
cp proxies.txt.example proxies.txt
# Edit proxies.txt with your proxies

# 3. Run setup (starts Docker container + configures proxies)
python3 setup.py

# 4. Search
python3 search.py
```

**Requires:** Docker running locally.

### Alternative: Docker Compose

If you prefer managing the container yourself:

```bash
# Edit settings.yml with your proxies (see proxies format in setup.py)
docker compose up -d
```

### Usage (Python)

```python
from search import search

results = search("site:example.com CEO")
for r in results["results"]:
    print(r["title"], r["link"])
```

### Usage (cURL)

Once SearXNG is running, query it directly:

```bash
curl "http://localhost:8080/search?q=your+query&format=json"
```

---

## Proxy Format

Each tool has its own `proxies.txt` file:

- **Website Crawler:** `ip:port:username:password`
- **SearXNG Search:** `http://username:password@ip:port`

Residential proxies recommended for best results. Datacenter proxies work but may get blocked more frequently by Cloudflare sites.

# gtm-activities

Two self-hosted tools for scraping websites and searching Google at scale — no API keys or subscriptions needed. Just add your proxies and go.

---

## What's in here

| Tool | What it does | Speed |
|------|-------------|-------|
| **Website Crawler** | Give it any URL, get back the page's text content | ~500 sites/min |
| **SearXNG Search** | Self-hosted Google search — unlimited queries | As fast as your proxies |

---

## Before you start

You need these installed on your machine:

| Requirement | Check if you have it | How to install (Mac) |
|-------------|---------------------|---------------------|
| Node.js 18+ | `node --version` | `brew install node` or [nodejs.org](https://nodejs.org) |
| Python 3 | `python3 --version` | `brew install python3` or [python.org](https://python.org) |
| Docker | `docker --version` | [Docker Desktop](https://docker.com/products/docker-desktop) (open the app after installing) |
| Proxies | You need residential proxies | Buy from Bright Data, IPRoyal, Smartproxy, Oxylabs, Decodo |

---

## Tool 1: Website Crawler

Extracts text content from any website. Handles Cloudflare, JS-rendered pages, everything.

### Quick start

```bash
cd website-crawler
cp proxies.txt.example proxies.txt        # then paste your proxies in this file
cp websites.txt.example websites.txt      # then paste your target URLs in this file
bash start.sh                             # installs everything + starts the server
```

Then in a **second terminal tab**:
```bash
cd website-crawler
node crawl-list.js                        # scrapes all URLs, saves to results.json
```

That's it. Open `results.json` for your scraped content.

### Detailed setup (if start.sh doesn't work)

```bash
# Go into the folder
cd website-crawler

# Install packages
npm install

# Download the browser engine (one-time, ~80MB)
npx camoufox fetch

# Create your proxy file
cp proxies.txt.example proxies.txt
```

Now open `proxies.txt` in any text editor and paste your proxies, one per line:
```
ip:port:username:password
ip:port:username:password
ip:port:username:password
```

Example:
```
192.168.1.100:12323:myuser:mypass123
10.0.0.50:8080:user2:secretpass
```

### Run it

```bash
node server.js
```

You should see:
```
[website-crawl] Listening on port 9004 with 30 proxies, 32 tls threads, 15 warm browsers
```

### Scrape a list of websites (most common use case)

1. Create your list of target websites:
```bash
cp websites.txt.example websites.txt
```

2. Open `websites.txt` and paste your prospect/company URLs:
```
https://stripe.com
https://notion.so
https://linear.app
https://posthog.com
https://vercel.com
```

3. Run the bulk scraper (in a separate terminal — keep `server.js` running):
```bash
node crawl-list.js
```

Output:
```
Loaded 5 websites from websites.txt
Concurrency: 10 | Server: http://localhost:9004

  [1/5] https://stripe.com — 1847 chars
  [2/5] https://notion.so — 1203 chars
  [3/5] https://linear.app — 956 chars
  ...

Done! 5/5 scraped successfully
Results saved to results.json
```

4. Open `results.json` — each entry has the website's extracted text content ready for enrichment, ICP scoring, personalization, etc.

### Single URL (for testing)

```bash
curl -X POST http://localhost:9004/scrape-website \
  -H "Content-Type: application/json" \
  -H "x-api-key: changeme" \
  -d '{"url": "https://example.com"}'
```

### Optional: Set a custom API key

```bash
API_KEY=my-secret-key node server.js
```

Then use that key in the `x-api-key` header.

---

## Tool 2: SearXNG Search

Run unlimited Google searches through a self-hosted search engine with proxy rotation.

### Quick start

```bash
cd searxng-search
cp proxies.txt.example proxies.txt        # then paste your proxies in this file
cp queries.txt.example queries.txt        # then paste your search queries in this file
bash start.sh                             # installs deps, starts Docker, configures everything
python3 search-list.py                    # runs all queries, saves to results.json
```

That's it. Open `results.json` for your search results.

### Detailed setup (if start.sh doesn't work)

Make sure Docker Desktop is **open and running** first.

```bash
# Go into the folder
cd searxng-search

# Install the Python HTTP library
pip3 install httpx

# Create your proxy file
cp proxies.txt.example proxies.txt
```

Open `proxies.txt` and paste your proxies, one per line:
```
http://username:password@ip:port
http://username:password@ip:port
```

Example:
```
http://myuser:mypass123@192.168.1.100:12323
http://user2:secretpass@10.0.0.50:8080
```

### Run setup

```bash
python3 setup.py
```

This starts a Docker container, injects your proxies, and tests it. You should see:
```
SearXNG is running with proxies!
```

### Run a list of search queries (most common use case)

1. Create your query list:
```bash
cp queries.txt.example queries.txt
```

2. Open `queries.txt` and add your search queries (one per line):
```
"VP of Sales" AND "SaaS" site:linkedin.com
"Head of Growth" "Series A" site:linkedin.com/in
site:techcrunch.com "raised" "Series B" 2024
"CEO" "fintech" "San Francisco"
"marketing director" "ecommerce" "hiring"
```

3. Run the bulk searcher:
```bash
python3 search-list.py
```

Output:
```
Loaded 5 queries from queries.txt

  [1/5] "VP of Sales" AND "SaaS" site:linkedin... -> 10 results (LIVE)
  [2/5] "Head of Growth" "Series A" site:linke... -> 8 results (LIVE)
  ...

Done! 43 total results from 5 queries
Saved to results.json
```

4. Open `results.json` — each query's results include title, link, and snippet. Use for prospect discovery, competitor research, lead sourcing, etc.

### Single query (for testing)

```bash
python3 search.py
```

Type your query interactively, or use in your own scripts:

```python
from search import search

results = search("best CRM for startups")
for r in results["results"]:
    print(r["title"], r["link"])
```

Or hit it directly with curl:
```bash
curl "http://localhost:8080/search?q=your+query&format=json"
```

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `npm install` fails with build errors | Install build tools: `xcode-select --install` (Mac) |
| "Missing proxies.txt" | You need to create it: `cp proxies.txt.example proxies.txt` and add your proxies |
| "Cannot connect to Docker daemon" | Open Docker Desktop app |
| Port already in use | Change port: `PORT=9005 node server.js` or edit docker port in setup.py |
| SearXNG returns 0 results | Your proxies might be dead — test one: `curl -x http://user:pass@ip:port https://google.com` |
| Crawler returns 202 for everything | Proxies are failing — check console logs for errors |
| "Cannot find module" | Run `npm install` again |

---

## Proxy format cheat sheet

The two tools use slightly different formats:

| Tool | Format | Example |
|------|--------|---------|
| Website Crawler | `ip:port:user:pass` | `192.168.1.100:12323:myuser:mypass` |
| SearXNG Search | `http://user:pass@ip:port` | `http://myuser:mypass@192.168.1.100:12323` |

Most proxy providers give you the first format. For SearXNG, just rearrange it.

Residential proxies or rotating mobile proxies recommended. Good providers: Oxylabs, IPRoyal, Decodo, Bright Data.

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

### Setup (5 minutes)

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

### Use it

Send a POST request to scrape any site:

```bash
curl -X POST http://localhost:9004/scrape-website \
  -H "Content-Type: application/json" \
  -H "x-api-key: changeme" \
  -d '{"url": "https://example.com"}'
```

You'll get back:
```json
{
  "content": "the extracted page text...",
  "domain": "example.com",
  "method": "tls-client"
}
```

### Optional: Set a custom API key

```bash
API_KEY=my-secret-key node server.js
```

Then use that key in the `x-api-key` header.

---

## Tool 2: SearXNG Search

Run unlimited Google searches through a self-hosted search engine with proxy rotation.

### Setup (3 minutes)

Make sure Docker Desktop is **open and running** first.

```bash
# Go into the folder
cd searxng-search

# Install the Python HTTP library
pip install httpx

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

### Use it

```bash
python3 search.py
```

Type your query and get Google results. Or use it in your own code:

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

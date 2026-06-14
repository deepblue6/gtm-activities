import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as cheerio from "cheerio";
import { Camoufox } from "camoufox-js";
import { ModuleClient, SessionClient } from "tlsclientwrapper";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = process.env.PORT || 9004;
const API_KEY = process.env.API_KEY || "changeme";
const MIN_CONTENT_LENGTH = 500;
const FETCH_TIMEOUT_MS = 8000;
const MAX_BROWSERS = parseInt(process.env.MAX_BROWSERS || "15", 10);
const BROWSER_RECYCLE_JOBS = parseInt(process.env.BROWSER_RECYCLE || "40", 10);
const BROWSER_QUEUE_MAX = parseInt(process.env.QUEUE_MAX || "1000", 10);
const CACHE_TTL_MS = parseInt(process.env.CACHE_TTL_MS || String(24 * 60 * 60 * 1000), 10);
const NEG_CACHE_TTL_MS = parseInt(process.env.NEG_CACHE_TTL_MS || String(10 * 60 * 1000), 10);
const CACHE_MAX = parseInt(process.env.CACHE_MAX || "20000", 10);
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const TLS_IDENTIFIER = "chrome_133";
const TLS_MAX_THREADS = parseInt(process.env.TLS_THREADS || "32", 10);

// ── Proxy pool ──────────────────────────────────────────────────────────────
// Load proxies from proxies.txt (one per line, format: ip:port:user:pass)
const PROXY_FILE = path.join(__dirname, "proxies.txt");
if (!fs.existsSync(PROXY_FILE)) {
  console.error(`[website-crawl] Missing proxies.txt — create it with one proxy per line (ip:port:user:pass)`);
  process.exit(1);
}
const PROXIES = fs
  .readFileSync(PROXY_FILE, "utf-8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));

if (PROXIES.length === 0) {
  console.error("[website-crawl] proxies.txt is empty");
  process.exit(1);
}

let proxyIndex = 0;
function getNextProxy() {
  const entry = PROXIES[proxyIndex % PROXIES.length];
  proxyIndex++;
  const i = entry.indexOf(":");
  const j = entry.indexOf(":", i + 1);
  const server = entry.slice(0, j); // ip:port
  const [username, password] = entry.slice(j + 1).split(":");
  return { server, username, password, url: `http://${username}:${password}@${server}` };
}

// ── tls-client singleton (worker pool + reusable session) ────────────────────
let tlsModule, tlsSession;
function getTlsSession() {
  if (!tlsSession) {
    tlsModule = new ModuleClient({ maxThreads: TLS_MAX_THREADS });
    tlsSession = new SessionClient(tlsModule, {
      tlsClientIdentifier: TLS_IDENTIFIER,
      timeoutSeconds: Math.ceil(FETCH_TIMEOUT_MS / 1000),
    });
  }
  return tlsSession;
}

// ── HTML → text extraction (cheerio) ────────────────────────────────────────
function extractText(html, url, log) {
  const $ = cheerio.load(html);
  $("script, style, nav, footer, header, noscript, iframe").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();
  log(`cheerio body text: ${text.length} chars`);
  return text;
}

// ── Cloudflare / JS-shell challenge detection ───────────────────────────────
function detectChallenge(html, headers, log) {
  if (headers) {
    const hit = Object.keys(headers).find((k) => k.toLowerCase() === "cf-mitigated");
    if (hit && headers[hit]) {
      log(`challenge detected: cf-mitigated header (${headers[hit]})`);
      return true;
    }
  }

  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = (titleMatch ? titleMatch[1] : "").toLowerCase();
  if (title.includes("just a moment")) {
    log("challenge detected: 'Just a moment' title");
    return true;
  }
  if (title.includes("attention required")) {
    log("challenge detected: 'Attention Required' title");
    return true;
  }

  const lower = html.toLowerCase();
  if (lower.includes("_cf_chl")) {
    log("challenge detected: _cf_chl marker");
    return true;
  }
  if (lower.includes("challenge-platform")) {
    log("challenge detected: challenge-platform marker");
    return true;
  }

  const noscriptCount = (html.match(/<noscript[\s>]/gi) || []).length;
  if (noscriptCount >= 2 && lower.includes("enable javascript")) {
    log(`challenge detected: noscript-heavy shell (${noscriptCount} noscript blocks)`);
    return true;
  }

  return false;
}

// ── Tier 1: tls-client (Chrome TLS impersonation) ───────────────────────────
async function scrapeWithTlsClient(url, log) {
  const proxy = getNextProxy();
  log(`tls-client via proxy ${proxy.server}`);

  const session = getTlsSession();
  const start = Date.now();
  const response = await session.get(url, {
    proxyUrl: proxy.url,
    followRedirects: true,
    withoutCookieJar: true,
    timeoutSeconds: Math.ceil(FETCH_TIMEOUT_MS / 1000),
    headers: {
      "User-Agent": CHROME_UA,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });

  const html = response.body || "";
  log(
    `fetched ${(html.length / 1024).toFixed(1)}kb in ${Date.now() - start}ms (HTTP ${response.status})`
  );

  return { html, headers: response.headers, text: extractText(html, url, log) };
}

// ── Result cache ────────────────────────────────────────────────────────────
const cache = new Map();
function cacheGet(url) {
  const e = cache.get(url);
  if (!e) return null;
  if (Date.now() > e.expires) {
    cache.delete(url);
    return null;
  }
  return e;
}
function cacheSet(url, content, domain, ttl = CACHE_TTL_MS) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(url, {
    content,
    domain,
    fetched_at: new Date().toISOString(),
    expires: Date.now() + ttl,
  });
}

// ── Browser job queue (bounded, deduped) ────────────────────────────────────
const jobQueue = [];
const inflightUrls = new Set();
const jobWaiters = [];

function enqueueBrowserJob(url, domain) {
  if (inflightUrls.has(url)) return "inflight";
  if (jobQueue.length >= BROWSER_QUEUE_MAX) return "full";
  inflightUrls.add(url);
  jobQueue.push({ url, domain });
  const w = jobWaiters.shift();
  if (w) w();
  return "queued";
}
function dequeueBrowserJob() {
  if (jobQueue.length) return Promise.resolve(jobQueue.shift());
  return new Promise((resolve) => jobWaiters.push(() => resolve(jobQueue.shift())));
}

// ── Warm browser pool ───────────────────────────────────────────────────────
const liveBrowsers = new Set();

async function launchBrowser() {
  const p = getNextProxy();
  const browser = await Camoufox({
    headless: true,
    geoip: true,
    proxy: { server: `http://${p.server}`, username: p.username, password: p.password },
  });
  liveBrowsers.add(browser);
  return { browser, proxy: p.server };
}

async function recycleBrowser(slot) {
  if (slot?.browser) {
    liveBrowsers.delete(slot.browser);
    try { await slot.browser.close().catch(() => {}); } catch {}
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await launchBrowser();
    } catch (e) {
      console.error(`[website-crawl] browser relaunch failed (attempt ${attempt + 1}): ${e.message}`);
      await new Promise((r) => setTimeout(r, Math.min(30000, 2000 * (attempt + 1))));
    }
  }
}

async function scrapeWithPooledBrowser(browser, url, domain, reqId, log) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "en-US",
  });
  try {
    const page = await context.newPage();

    await page.route("**/*", (route) => {
      const type = route.request().resourceType();
      if (["image", "stylesheet", "font", "media"].includes(type)) route.abort();
      else route.continue();
    });

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForTimeout(2000);

    const text = await page.evaluate(() => {
      const el = document.querySelector("article") || document.body;
      return el?.innerText || "";
    });
    const result = text.replace(/\s+/g, " ").trim();
    log(`pooled browser got ${result.length} chars`);
    return result;
  } finally {
    await context.close().catch(() => {});
  }
}

async function browserWorker(id) {
  let slot = await recycleBrowser(null);
  console.log(`[website-crawl] browser worker ${id} warm (proxy ${slot.proxy})`);
  let jobs = 0;
  for (;;) {
    const job = await dequeueBrowserJob();
    const reqId = Math.random().toString(36).slice(2, 8);
    const log = (msg) => console.log(`[browser:${id}:${reqId}] [${job.domain}] ${msg}`);
    const start = Date.now();
    try {
      const content = await scrapeWithPooledBrowser(slot.browser, job.url, job.domain, reqId, log);
      if (content && content.length >= MIN_CONTENT_LENGTH) {
        cacheSet(job.url, content, job.domain);
        log(`DONE cached chars=${content.length} in ${Date.now() - start}ms`);
      } else {
        cacheSet(job.url, content || "", job.domain, NEG_CACHE_TTL_MS);
        log(`DONE short chars=${(content || "").length} in ${Date.now() - start}ms (neg-cached)`);
      }
    } catch (e) {
      cacheSet(job.url, "", job.domain, NEG_CACHE_TTL_MS);
      log(`FAILED: ${e.message} in ${Date.now() - start}ms (neg-cached)`);
    } finally {
      inflightUrls.delete(job.url);
      jobs++;
      if (jobs >= BROWSER_RECYCLE_JOBS) {
        log(`recycling browser after ${jobs} jobs`);
        slot = await recycleBrowser(slot);
        jobs = 0;
      }
    }
  }
}

function startBrowserPool() {
  for (let i = 0; i < MAX_BROWSERS; i++) {
    setTimeout(() => browserWorker(i), i * 500);
  }
}

// ── Content sanitizer ───────────────────────────────────────────────────────
function sanitize(content) {
  return content
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "")
    .replace(/"/g, "")
    .replace(/'/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
}

// ── HTTP server ─────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  if (req.method !== "POST" || req.url !== "/scrape-website") {
    res.writeHead(404);
    return res.end(JSON.stringify({ error: "Not found" }));
  }

  const key = req.headers["x-api-key"];
  if (key !== API_KEY) {
    res.writeHead(401);
    return res.end(JSON.stringify({ error: "Unauthorized" }));
  }

  let body = "";
  for await (const chunk of req) body += chunk;

  let url;
  try {
    ({ url } = JSON.parse(body));
  } catch {
    res.writeHead(400);
    return res.end(JSON.stringify({ error: "Invalid JSON" }));
  }

  if (!url) {
    res.writeHead(400);
    return res.end(JSON.stringify({ error: "url is required" }));
  }

  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }

  const domain = new URL(url).hostname;
  const reqId = Math.random().toString(36).slice(2, 8);
  const log = (msg) => console.log(`[crawl:${reqId}] [${domain}] ${msg}`);
  log(`START ${url}`);

  // Tier 1: tls-client
  try {
    const r = await scrapeWithTlsClient(url, log);
    const challenged = detectChallenge(r.html, r.headers, log);
    if (!challenged && r.text.length >= MIN_CONTENT_LENGTH) {
      log(`DONE method=tls-client chars=${r.text.length}`);
      res.writeHead(200);
      return res.end(JSON.stringify({
        content: sanitize(r.text),
        domain,
        method: "tls-client",
        fetched_at: new Date().toISOString(),
      }));
    }
    log(challenged
      ? "tls-client hit a challenge -> browser tier"
      : `tls-client short (${r.text.length} chars) -> browser tier`);
  } catch (e) {
    log(`tls-client FAILED: ${e.message} -> browser tier`);
  }

  // Tier 2: browser (serve from cache or queue)
  const cached = cacheGet(url);
  if (cached) {
    log(`DONE method=cache chars=${cached.content.length}`);
    res.writeHead(200);
    return res.end(JSON.stringify({
      content: sanitize(cached.content),
      domain,
      method: "cache",
      fetched_at: cached.fetched_at,
    }));
  }

  const queueState = enqueueBrowserJob(url, domain);
  if (queueState === "full") {
    log(`browser queue full (${jobQueue.length}), shedding`);
    res.writeHead(503);
    return res.end(JSON.stringify({ status: "busy", domain, retry_after_ms: 15000 }));
  }
  log(`queued for browser tier (${queueState}, depth=${jobQueue.length})`);
  res.writeHead(202);
  return res.end(JSON.stringify({ status: "pending", queue: queueState, domain, retry_after_ms: 8000 }));
});

server.listen(PORT, () => {
  console.log(`[website-crawl] Listening on port ${PORT} with ${PROXIES.length} proxies, ${TLS_MAX_THREADS} tls threads, ${MAX_BROWSERS} warm browsers`);
  startBrowserPool();
});

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, async () => {
    try { if (tlsSession) await tlsSession.destroySession(); } catch {}
    try { if (tlsModule) await tlsModule.terminate(); } catch {}
    for (const b of liveBrowsers) {
      try { await b.close().catch(() => {}); } catch {}
    }
    process.exit(0);
  });
}

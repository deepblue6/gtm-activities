/**
 * Bulk Website Crawler
 *
 * Put your website URLs in websites.txt (one per line), then run:
 *    node crawl-list.js
 *
 * Results are saved to results.json
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SERVER = process.env.SERVER_URL || "http://localhost:9004";
const API_KEY = process.env.API_KEY || "changeme";
const INPUT_FILE = path.join(__dirname, "websites.txt");
const OUTPUT_FILE = path.join(__dirname, "results.json");
const CONCURRENCY = parseInt(process.env.CONCURRENCY || "10", 10);
const RETRY_DELAY_MS = 9000; // wait before retrying a 202 (pending) response
const MAX_RETRIES = 3;

// ── Load websites ────────────────────────────���──────────────────────────────
if (!fs.existsSync(INPUT_FILE)) {
  console.error(`\nMissing websites.txt!\n`);
  console.error(`Create it with one URL per line:`);
  console.error(`  https://company1.com`);
  console.error(`  https://company2.com`);
  console.error(`  https://company3.io\n`);
  process.exit(1);
}

const urls = fs
  .readFileSync(INPUT_FILE, "utf-8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));

if (urls.length === 0) {
  console.error("websites.txt is empty — add URLs (one per line)");
  process.exit(1);
}

console.log(`\nLoaded ${urls.length} websites from websites.txt`);
console.log(`Concurrency: ${CONCURRENCY} | Server: ${SERVER}\n`);

// ── Check server is running ─────────────────────────────────────────────────
async function checkServer() {
  try {
    await fetch(`${SERVER}/scrape-website`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
      body: JSON.stringify({ url: "https://example.com" }),
    });
    return true;
  } catch (e) {
    if (e.cause?.code === "ECONNREFUSED" || e.message?.includes("ECONNREFUSED")) {
      console.error(`\nERROR: The crawler server is not running!\n`);
      console.error(`You need to start it first. Open a new terminal tab and run:\n`);
      console.error(`    cd website-crawler`);
      console.error(`    node server.js\n`);
      console.error(`Then come back to this terminal and run this script again.\n`);
      process.exit(1);
    }
    return true; // other errors are fine, server is reachable
  }
}

// ── Scrape one URL ──────────────────────────────────────────────────────────
async function scrapeOne(url, retries = 0) {
  try {
    const res = await fetch(`${SERVER}/scrape-website`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
      body: JSON.stringify({ url }),
    });

    const data = await res.json();

    // 202 = queued for browser, retry after delay
    if (res.status === 202 && retries < MAX_RETRIES) {
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      return scrapeOne(url, retries + 1);
    }

    return { url, status: res.status, ...data };
  } catch (e) {
    return { url, status: "error", error: e.message };
  }
}

// ── Run in parallel batches ─────────────────────────────────────────────────
async function run() {
  const results = [];
  let done = 0;

  // Process in batches
  for (let i = 0; i < urls.length; i += CONCURRENCY) {
    const batch = urls.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(batch.map((url) => scrapeOne(url)));

    for (const r of batchResults) {
      results.push(r);
      done++;
      const status = r.content ? `${r.content.length} chars` : r.status;
      console.log(`  [${done}/${urls.length}] ${r.url} — ${status}`);
    }
  }

  // Save results
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(results, null, 2));
  const success = results.filter((r) => r.content && r.content.length > 0).length;
  console.log(`\nDone! ${success}/${urls.length} scraped successfully`);
  console.log(`Results saved to ${OUTPUT_FILE}\n`);
}

checkServer().then(() => run()).catch(console.error);

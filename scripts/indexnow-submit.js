#!/usr/bin/env node
/**
 * IndexNow submission (tells Bing and other IndexNow engines about new or changed pages right away).
 *
 * Usage:
 *   node scripts/indexnow-submit.js --all                 # every URL in the built sitemap
 *   node scripts/indexnow-submit.js --since <git-sha>     # only pages changed since <sha> (and listed in the sitemap)
 *   node scripts/indexnow-submit.js --all --dry-run       # print what would be sent, send nothing
 *
 * Reads the sitemap from _site/sitemap.xml (falls back to ./sitemap.xml).
 * The ownership key is served at https://www.healthexps.com/<key>.txt (file in the repo root).
 * Never fails a deploy: it exits 0 even if the submission fails (prints a warning).
 */
const fs = require("fs");
const { execSync } = require("child_process");

const KEY = "3588d493ba1464bd47876a61ad940779";
const HOST = "www.healthexps.com";
const ORIGIN = "https://" + HOST;
const ENDPOINT = "https://api.indexnow.org/indexnow";

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const all = args.includes("--all");
const sinceIdx = args.indexOf("--since");
const since = sinceIdx >= 0 ? args[sinceIdx + 1] : null;

function norm(u) {
  u = u.trim();
  if (!u.endsWith("/") && !/\.[a-z0-9]+$/i.test(u.split("/").pop())) u += "/";
  return u;
}

function sitemapLocs(xml) {
  const urls = new Set();
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) urls.add(norm(m[1]));
  return urls;
}

function srcToUrl(f) {
  if (!/\.(html|md|njk)$/.test(f)) return null;
  if (/^(_|node_modules|netlify|scripts|docs|\.github)/.test(f)) return null;
  let p = f.replace(/\.(html|md|njk)$/, "");
  if (p === "index") return ORIGIN + "/";
  if (p.endsWith("/index")) p = p.slice(0, -"/index".length);
  return norm(ORIGIN + "/" + p);
}

(async () => {
  const file = ["_site/sitemap.xml", "sitemap.xml"].find((f) => fs.existsSync(f));
  const inSitemap = sitemapLocs(fs.readFileSync(file, "utf8"));
  let urls;
  if (all || !since) {
    urls = [...inSitemap];
  } else {
    const changed = execSync("git diff --name-only " + since + " HEAD", { encoding: "utf8" })
      .split("\n").filter(Boolean);
    const set = new Set();
    if (changed.includes("sitemap.xml")) {
      let prev = new Set();
      try { prev = sitemapLocs(execSync("git show " + since + ":sitemap.xml", { encoding: "utf8" })); } catch (e) {}
      for (const u of inSitemap) if (!prev.has(u)) set.add(u);
    }
    for (const f of changed) {
      const u = srcToUrl(f);
      if (u && inSitemap.has(u)) set.add(u);
    }
    urls = [...set];
  }
  console.log("IndexNow: " + urls.length + " URL(s) to submit" + (dry ? " (dry run)" : ""));
  if (!urls.length) return;
  if (dry) { urls.slice(0, 20).forEach((u) => console.log("  " + u)); return; }
  const body = { host: HOST, key: KEY, keyLocation: ORIGIN + "/" + KEY + ".txt", urlList: urls };
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
  console.log("IndexNow response: HTTP " + res.status + " " + (await res.text()).slice(0, 200));
  if (res.status !== 200 && res.status !== 202) console.log("::warning::IndexNow returned HTTP " + res.status);
})().catch((e) => console.log("::warning::IndexNow submission failed: " + e.message));

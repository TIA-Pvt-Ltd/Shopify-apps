import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const shop = normalizeShop(process.argv[2]);
const origin = process.argv[3]?.replace(/\/$/, "");
if (!shop || !origin) {
  console.error("Usage: node scripts/install-storefront.mjs <shop.myshopify.com> <https-origin>");
  console.error("Example: node scripts/install-storefront.mjs test-swsiowz0.myshopify.com https://xxxx.trycloudflare.com");
  process.exit(1);
}

function normalizeShop(value) {
  if (!value) return "";
  return String(value)
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "")
    .toLowerCase();
}

const snippet = `<!-- traffic-blocker:native -->
<script>
(function () {
  if (window.Shopify && window.Shopify.designMode) return;
  var root = document.documentElement;
  var prior = "";
  try { prior = sessionStorage.getItem("tb_decision") || ""; } catch (error) { prior = ""; }
  if (prior === "block" || prior === "rate_limit") root.classList.add("tb-blocked", "tb-hold");
  else if (prior !== "allow" && prior !== "challenge") root.classList.add("tb-hold");
  setTimeout(function () {
    if (!root.classList.contains("tb-decided") && !root.classList.contains("tb-blocked")) {
      root.classList.remove("tb-hold");
      if (window.__tbAnalytics) window.__tbAnalytics.release();
    }
  }, 2500);
})();
</script>
<style>
  html.tb-hold, html.tb-blocked { background: #0f172a !important; }
  html.tb-hold body, html.tb-blocked body { display: none !important; }
</style>
<script src="${origin}/storefront/embed.js" data-shop="{{ shop.permanent_domain }}"></script>
<!-- /traffic-blocker:native -->`;
const marker = /<!-- traffic-blocker:native -->[\s\S]*?<!-- \/traffic-blocker:native -->/;

console.log("Updating the live theme with Shopify CLI.");
console.log("themeFilesUpsert is not used: Shopify requires a protected theme-file exemption for that mutation.");
installWithCli();
console.log(`Storefront script installed via Shopify CLI on ${shop}`);
console.log(`Embed origin: ${origin}/storefront/embed.js`);

function injectSnippet(current, nextSnippet) {
  if (marker.test(current)) return current.replace(marker, nextSnippet);
  if (/<head[^>]*>/i.test(current)) return current.replace(/<head[^>]*>/i, (open) => `${open}\n${nextSnippet}`);
  if (!current.includes("</body>")) throw new Error("layout/theme.liquid has no head or body tag");
  return current.replace("</body>", `${nextSnippet}\n</body>`);
}

function installWithCli() {
  const workdir = resolve(tmpdir(), `tb-theme-cli-${Date.now()}`);
  mkdirSync(workdir, { recursive: true });
  try {
    runShopify([
      "theme", "pull",
      "--store", shop,
      "--live",
      "--only", "layout/theme.liquid",
      "--path", workdir,
      "--force",
    ], "pull");
    const liquidPath = resolve(workdir, "layout", "theme.liquid");
    const current = readFileSync(liquidPath, "utf8");
    writeFileSync(liquidPath, injectSnippet(current, snippet), "utf8");
    runShopify([
      "theme", "push",
      "--store", shop,
      "--live",
      "--only", "layout/theme.liquid",
      "--nodelete",
      "--path", workdir,
      "--allow-live",
    ], "push");
  } finally {
    rmSync(workdir, { recursive: true, force: true });
  }
}

function runShopify(args, action) {
  const result = spawnSync("shopify", args, { encoding: "utf8", shell: true });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    throw new Error(`shopify theme ${action} failed with code ${result.status ?? "unknown"}`);
  }
}

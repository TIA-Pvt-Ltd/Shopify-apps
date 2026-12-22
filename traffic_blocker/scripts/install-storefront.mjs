import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const shop = normalizeShop(process.argv[2]);
if (!shop) {
  console.error("Usage: node scripts/install-storefront.mjs <shop.myshopify.com>");
  console.error("Example: node scripts/install-storefront.mjs bot-blocker-yrd4kx7e.myshopify.com");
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

const marker = /<!-- traffic-blocker:native -->[\s\S]*?<!-- \/traffic-blocker:native -->\n?/;
const editorUrl = `https://${shop}/admin/themes/current/editor?context=apps`;

console.log("Traffic Blocker uses a theme app embed. Theme files are not modified.");
removeLeftoverSnippet();
console.log(`Enable the Traffic Blocker app embed in the theme editor: ${editorUrl}`);

function removeLeftoverSnippet() {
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
    if (!marker.test(current)) {
      console.log("No leftover Traffic Blocker snippet was found in layout/theme.liquid.");
      return;
    }
    writeFileSync(liquidPath, current.replace(marker, ""), "utf8");
    runShopify([
      "theme", "push",
      "--store", shop,
      "--live",
      "--only", "layout/theme.liquid",
      "--nodelete",
      "--path", workdir,
      "--allow-live",
    ], "push");
    console.log("Removed the leftover Traffic Blocker snippet from layout/theme.liquid.");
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

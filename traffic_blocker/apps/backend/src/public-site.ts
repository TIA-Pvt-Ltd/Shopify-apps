const APP_NAME = "Traffic Blocker";
const COMPANY = "Technoid Infusion Agency Private Limited";
const SUPPORT_EMAIL = "support@return-eu.com";
const ADDRESS = [
  "Second Floor, Cabin no. 201, D-234, Phase 8B",
  "Industrial Area, Sector 74",
  "Sahibzada Ajit Singh Nagar, Punjab 160062",
  "India",
];

const SITE_CSS = `
  :root {
    --bg: #f3f5f7;
    --surface: #ffffff;
    --ink: #122033;
    --muted: #5c6b7a;
    --line: #e3e8ee;
    --link: #0b5cab;
    --accent: #0f766e;
    --accent-soft: #e7f5f3;
    --shadow: 0 12px 32px rgba(18, 32, 51, 0.06);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #10151c;
      --surface: #18212c;
      --ink: #e8eef5;
      --muted: #a8b4c2;
      --line: #2c3948;
      --link: #8ebfff;
      --accent: #5eead4;
      --accent-soft: #143f3a;
      --shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
    }
  }
  * { box-sizing: border-box; }
  html { background: var(--bg); }
  body {
    margin: 0;
    background:
      radial-gradient(900px 420px at 50% -120px, var(--accent-soft), transparent 70%),
      var(--bg);
    color: var(--ink);
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 16px;
    line-height: 1.6;
  }
  a { color: var(--link); }
  .site-header {
    position: sticky; top: 0; z-index: 2;
    background: color-mix(in srgb, var(--bg) 88%, transparent);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--line);
  }
  .site-header-inner, .site-footer-inner, .wrap {
    width: min(1080px, calc(100% - 32px));
    margin: 0 auto;
  }
  .site-header-inner {
    display: flex; align-items: center; gap: 20px;
    min-height: 68px;
  }
  .brand {
    display: inline-flex; align-items: center; gap: 10px;
    color: var(--ink); text-decoration: none; font-weight: 700; letter-spacing: -0.02em;
    margin-right: auto;
  }
  .brand svg { display: block; }
  .nav { display: flex; flex-wrap: wrap; gap: 6px 4px; }
  .nav a {
    color: var(--muted); text-decoration: none; font-size: 0.95rem; font-weight: 600;
    padding: 8px 12px; border-radius: 999px;
  }
  .nav a:hover, .nav a[aria-current="page"] { color: var(--ink); background: var(--surface); }
  .hero { padding: 72px 0 28px; text-align: center; }
  .eyebrow {
    display: inline-flex; align-items: center; gap: 8px;
    margin: 0 0 16px; padding: 6px 12px; border-radius: 999px;
    background: var(--surface); border: 1px solid var(--line);
    color: var(--accent); font-size: 0.82rem; font-weight: 700; letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  h1 { font-size: clamp(2.2rem, 5vw, 3.4rem); line-height: 1.12; letter-spacing: -0.035em; margin: 0 0 16px; }
  .lead { max-width: 680px; margin: 0 auto 12px; font-size: 1.15rem; color: var(--muted); }
  .install { margin: 0; color: var(--ink); font-weight: 600; }
  .section { padding: 28px 0 8px; }
  .cards, .plans { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
  .card, .plan {
    background: var(--surface); border: 1px solid var(--line); border-radius: 16px;
    box-shadow: var(--shadow); padding: 22px;
  }
  .card h2, .plan h2 { font-size: 1.05rem; margin: 12px 0 8px; letter-spacing: -0.02em; }
  .card p, .plan p { margin: 0; color: var(--muted); }
  .mark {
    width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center;
    background: var(--accent-soft); color: var(--accent);
  }
  .plan .price { margin: 8px 0 4px; color: var(--ink); font-size: 1.8rem; font-weight: 700; letter-spacing: -0.03em; }
  .plan .price span { font-size: 0.95rem; font-weight: 600; color: var(--muted); }
  .plan.featured { border-color: var(--accent); }
  .site-footer { margin-top: 56px; border-top: 1px solid var(--line); padding: 28px 0 40px; color: var(--muted); }
  .site-footer-inner { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; font-size: 0.92rem; }
  .site-footer a { text-decoration: none; font-weight: 600; }
  .site-footer nav { display: flex; gap: 16px; flex-wrap: wrap; }
  .article { width: min(760px, calc(100% - 32px)); margin: 0 auto; padding: 40px 0 8px; }
  .article h1 { font-size: clamp(2rem, 4vw, 2.6rem); }
  .article h2 { font-size: 1.25rem; margin: 36px 0 8px; letter-spacing: -0.02em; }
  .article h3 { font-size: 1.05rem; margin: 22px 0 4px; }
  .article p, .article ul, .article ol { margin: 0 0 16px; }
  .article ul, .article ol { padding-left: 1.3em; }
  .article li { margin-bottom: 6px; }
  .pp-meta { color: var(--muted); margin-top: -8px; }
  .pp-note {
    background: var(--surface); border: 1px solid var(--line); border-radius: 12px;
    padding: 14px 16px; margin: 0 0 24px;
  }
  address { font-style: normal; margin: 0 0 16px; }
  code { background: var(--accent-soft); padding: 1px 5px; border-radius: 4px; font-size: 0.9em; }
  @media (max-width: 800px) {
    .cards, .plans { grid-template-columns: 1fr; }
    .hero { padding-top: 40px; }
    .site-header-inner { align-items: flex-start; flex-direction: column; padding: 12px 0; }
    .brand { margin-right: 0; }
  }
`;

function addressBlock(): string {
  return `<address><strong>${COMPANY}</strong>${ADDRESS.map((line) => `<span><br/>${line}</span>`).join("")}</address>`;
}

function mailLink(): string {
  return `<a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>`;
}

function mark(): string {
  return `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3.5 5 6.4v5.2c0 4.2 2.8 7.2 7 8.9 4.2-1.7 7-4.7 7-8.9V6.4L12 3.5Z"/><path d="M9 12.1 11 14.2 15.2 9.8"/></svg>`;
}

function nav(active: string): string {
  const item = (href: string, label: string, key: string) =>
    `<a href="${href}"${active === key ? ` aria-current="page"` : ""}>${label}</a>`;
  return `<header class="site-header"><div class="site-header-inner"><a class="brand" href="/">${mark()}${APP_NAME}</a><nav class="nav" aria-label="Site">${item("/support", "Support", "support")}${item("/privacy", "Privacy policy", "privacy")}${item("/terms", "Terms of Service", "terms")}</nav></div></header>`;
}

function footer(): string {
  return `<footer class="site-footer"><div class="site-footer-inner"><div>${APP_NAME} by ${COMPANY}</div><nav aria-label="Footer"><a href="/support">Support</a><a href="/privacy">Privacy policy</a><a href="/terms">Terms of Service</a></nav></div></footer>`;
}

function page(title: string, description: string, active: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <link rel="preconnect" href="https://cdn.shopify.com/"/>
  <link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css"/>
  <title>${title}</title>
  <meta name="description" content="${description}"/>
  <style>${SITE_CSS}</style>
</head>
<body>
  ${nav(active)}
  ${body}
  ${footer()}
</body>
</html>`;
}

function documentPage(title: string, description: string, active: string, body: string): string {
  return page(title, description, active, `<main class="article">${body}</main>`);
}

export function renderHomePage(): string {
  return page(
    `${APP_NAME} for Shopify`,
    "A Shopify app that lets merchants monitor and block storefront traffic by country, IP, ASN, bot signals, and custom rules.",
    "home",
    `<main>
      <section class="hero wrap">
        <p class="eyebrow">Shopify app</p>
        <h1>Control who reaches your storefront</h1>
        <p class="lead">Monitor and block unwanted traffic by country, IP address, ASN, bot signals, and custom rules.</p>
        <p class="install">Install it from the Shopify App Store, then open it from your Shopify admin.</p>
      </section>
      <section class="section wrap">
        <div class="cards">
          <article class="card"><div class="mark">${mark()}</div><h2>Country, IP, and ASN rules</h2><p>Decide who can reach the storefront, with quotas that match the plan.</p></article>
          <article class="card"><div class="mark">${mark()}</div><h2>Bots and custom rules</h2><p>Report or block automation, and combine conditions into your own rules.</p></article>
          <article class="card"><div class="mark">${mark()}</div><h2>Shopify billing</h2><p>Free stays report-only. Paid plans include a 7-day trial and are charged by Shopify.</p></article>
        </div>
      </section>
      <section class="section wrap" aria-label="Plans">
        <div class="plans">
          <article class="plan"><h2>Free</h2><p class="price">$0 <span>forever</span></p><p>Report-only protection and 7 days of history.</p></article>
          <article class="plan featured"><h2>Starter</h2><p class="price">$28 <span>/ month</span></p><p>Blocking, rule quotas, and a 7-day trial.</p></article>
          <article class="plan"><h2>Pro</h2><p class="price">$79 <span>/ month</span></p><p>Unlimited rules, advanced bots, and a 7-day trial.</p></article>
        </div>
      </section>
    </main>`,
  );
}

export function renderSupportPage(): string {
  return documentPage(
    `Support | ${APP_NAME}`,
    `Setup guide, FAQ, and contact details for the ${APP_NAME} Shopify app.`,
    "support",
    `<h1>Support</h1>
    <p class="pp-meta">Help with setting up and using ${APP_NAME} on your Shopify store.</p>
    <div class="pp-note"><strong>Need help?</strong> Email ${mailLink()}. Include your store’s myshopify.com address and a short description of what you expected to happen.</div>
    <h2>Getting started</h2>
    <ol>
      <li><strong>Install the app and open it from Shopify admin.</strong> The dashboard is embedded in your store admin.</li>
      <li><strong>Choose a plan on the Billing page.</strong> Free is report-only. Starter is $28 per month and Pro is $79 per month. Both paid plans include a 7-day trial. The prices are the plans published in Shopify, and Shopify bills them on your store invoice.</li>
      <li><strong>Turn on the theme app embed.</strong> ${APP_NAME} needs its theme embed so the storefront can ask the app what to do with a visit. Without it, native protection does not run.</li>
      <li><strong>Add the rules you need.</strong> Country, IP, ASN, bot, and custom rules each have a page in the app. Free can monitor traffic. Starter and Pro can block, up to the quotas shown on each rule page.</li>
      <li><strong>Read a blocked visitor the page you chose.</strong> Starter uses the default restriction page. Pro can customize that page or redirect the visitor.</li>
    </ol>
    <h2>Frequently asked questions</h2>
    <h3>Does the app stop a visitor before Shopify receives the request?</h3>
    <p>The standard Shopify embed runs after Shopify has already received the request. It can hide or replace the page for a blocked visitor, and it does not change Shopify’s own analytics. Pro includes an optional Cloudflare edge mode. Edge rules stay inactive until a live check shows that a matching request was rejected before it reached the store.</p>
    <h3>What can each plan do?</h3>
    <p>Free monitors traffic and keeps 7 days of history. It does not block. Starter blocks, with limits of 20 country rules, 30 IP rules, 50 ASN rules, and 25 custom rules, plus 30 days of history. Pro removes those quotas, adds advanced bot controls and the restriction-page builder, keeps 365 days of history, and can use edge protection.</p>
    <h3>How do I upgrade, downgrade, or cancel?</h3>
    <p>Open Billing in the app. Choosing Starter or Pro opens Shopify’s pricing page, where you approve the charge. To stop a paid plan, uninstall the app from Shopify admin under Settings, then Apps. Billing stops through Shopify. Charges already made are handled under Shopify’s billing rules.</p>
    <h3>A rule did not block the visitor I expected.</h3>
    <p>Confirm the theme embed is on, the rule is enabled, and your plan includes blocking. Country rules need GeoIP to be configured on the app server. A visit that arrived before you saved the rule is not rechecked. Edge protection applies only after its live check has succeeded.</p>
    <h3>What happens to my data if I uninstall?</h3>
    <p>The app stops for your store immediately and its access token is removed. When Shopify later sends the shop deletion webhook, we permanently delete that store’s rules, events, settings, and billing record. Save anything you need before you uninstall. The <a href="/privacy">privacy policy</a> has the details.</p>
    <h3>Does the app make my store legally compliant?</h3>
    <p>No. ${APP_NAME} is a traffic-control tool. It does not provide legal advice, and turning on a rule does not by itself meet a privacy, consumer, or sanctions obligation. You decide which visitors to block and which notice to show them.</p>
    <h2>Contact</h2>
    <p>Email ${mailLink()}.</p>
    <p>${APP_NAME} is provided by ${COMPANY}.</p>
    ${addressBlock()}`,
  );
}

export function renderPrivacyPage(): string {
  return documentPage(
    `Privacy Policy | ${APP_NAME}`,
    `How the ${APP_NAME} Shopify app collects, uses, stores, and deletes personal data.`,
    "privacy",
    `<h1>Privacy Policy</h1>
    <p class="pp-meta">Last updated: 14 December 2026</p>
    <p>${APP_NAME} (“the app”, “we”, “us”) is a Shopify app that lets a merchant monitor and, on a paid plan, block storefront visits using country, IP, ASN, bot, and custom rules. This policy explains what personal data the app processes, why, who else receives it, and how it is deleted.</p>
    <h2>1. Who is responsible for your data</h2>
    <p>The app is provided by ${COMPANY} (“we”, “us”):</p>
    ${addressBlock()}
    <p><strong>The merchant is the data controller</strong> for visitor and customer data processed to run their store. If you are a store visitor and want to access, correct, or delete data about you, contact the store first. They can pass a request through Shopify, and Shopify forwards the required webhooks to us.</p>
    <p><strong>We act as a data processor</strong> for that visitor data. We use it only to provide the app to that merchant. We do not sell it or use it for advertising. The merchant’s use of the app is covered by our <a href="/terms">Terms of Service</a>.</p>
    <p>For data about the merchant’s own shop (such as settings and the staff member using the app), we are responsible for that processing so we can operate the app.</p>
    <h2>2. What data we collect</h2>
    <h3>From storefront visits the app evaluates</h3>
    <ul>
      <li>A one-way hash of the visitor IP address, not the raw address, plus the country and network details derived from that IP (country, ASN, and whether the network looks like a VPN, proxy, Tor exit, or data center)</li>
      <li>A hash of the browser user agent, the browser and device type we classify from it, and the storefront path that was requested</li>
      <li>The decision the rules produced (allow, block, challenge, monitor, or rate limit) and the rule that caused it</li>
      <li>Aggregated counts for the merchant’s analytics, kept for the number of days included in their plan</li>
    </ul>
    <p>The app does not build Shopify customer profiles. It does not read customer names, emails, or order history to make a traffic decision. Browser-supplied country codes are ignored. The country comes from the IP observed by the server.</p>
    <h3>From merchants who install the app</h3>
    <ul>
      <li>The shop’s myshopify.com domain and the access token Shopify issues to the app, stored encrypted</li>
      <li>Rules, blocked-page content, bot settings, and other configuration the merchant saves</li>
      <li>The selected plan and subscription status reported by Shopify</li>
      <li>If the merchant connects Cloudflare edge protection on Pro: the zone details and API token they provide, stored encrypted, and the result of the protection check</li>
    </ul>
    <p>Billing is handled by Shopify. We never see or store payment card details.</p>
    <h2>3. Why we process the data</h2>
    <ul>
      <li><strong>To apply the merchant’s traffic rules</strong> and show the restriction page they configured.</li>
      <li><strong>To show the merchant what happened</strong>, including recent events and plan usage.</li>
      <li><strong>To operate the app</strong>, including installation, plan checks, and abuse protection such as request rate limits.</li>
    </ul>
    <p>For visitor data, the merchant’s legal basis is typically their legitimate interest in protecting the store, or a legal obligation they have identified (Art. 6(1)(f) or (c) GDPR). For merchant data, our legal basis is the contract to provide the app (Art. 6(1)(b) GDPR).</p>
    <h2>4. Where the data is stored</h2>
    <p>Shop configuration, hashed visit records, and analytics are stored in the app’s database. Access tokens and edge credentials are encrypted at rest. Traffic between the browser, Shopify, and the app is encrypted in transit (HTTPS).</p>
    <h2>5. Who else receives the data</h2>
    <ul>
      <li><strong>Shopify</strong>, which hosts the admin, sends the visit context the theme embed can see, and handles billing.</li>
      <li><strong>The infrastructure that hosts this app</strong>, which stores the database and runs the API.</li>
      <li><strong>Cloudflare</strong>, only if the merchant turns on edge protection and supplies their own Cloudflare credentials. In that case the merchant’s zone receives the firewall rules the app publishes. Those rules do not include customer profiles.</li>
      <li><strong>MaxMind GeoIP data</strong> is used on the app server to derive a country from an IP. The app does not send a visitor list to MaxMind.</li>
    </ul>
    <h2>6. How long we keep data and how it is deleted</h2>
    <ul>
      <li><strong>While the app is installed,</strong> rules and settings are kept so the merchant can run them. Visit analytics expire on the schedule for the current plan (7 days on Free, 30 days on Starter, 365 days on Pro).</li>
      <li><strong>Customer access and deletion requests:</strong> Shopify can send <code>customers/data_request</code> and <code>customers/redact</code>. This app does not store Shopify customer profiles. A customer redact therefore has no customer record to delete. Visit records are keyed by an IP hash, not by a Shopify customer id.</li>
      <li><strong>Uninstalling the app:</strong> the access token is deleted when the app is uninstalled. When Shopify sends <code>shop/redact</code>, we permanently delete the shop and the rules, events, analytics, settings, and billing data stored for it.</li>
    </ul>
    <h2>7. Your rights</h2>
    <p>Where the GDPR applies, you can ask to access, correct, delete, restrict, or object to processing of your personal data, and you can complain to a supervisory authority. Visitors should contact the store, which decides how the rules are used. Merchants can contact us directly.</p>
    <h2>8. Security</h2>
    <p>Admin requests are authenticated with Shopify. Storefront decisions are tied to the shop. Each store can only read its own rules and events. Secrets are encrypted before they are stored.</p>
    <h2>9. Changes to this policy</h2>
    <p>We may update this policy when the app changes. The “Last updated” date above shows when it last changed.</p>
    <h2>10. Contact</h2>
    <p>Questions about this policy: ${mailLink()}</p>
    <p>See also: <a href="/terms">Terms of Service</a></p>
    ${addressBlock()}`,
  );
}

export function renderTermsPage(): string {
  return documentPage(
    `Terms of Service | ${APP_NAME}`,
    `The terms that apply to merchants who install and use the ${APP_NAME} Shopify app.`,
    "terms",
    `<h1>Terms of Service</h1>
    <p class="pp-meta">Last updated: 14 December 2026</p>
    <p>These Terms of Service (“Terms”) apply to merchants who install or use the ${APP_NAME} Shopify app (“the app”). The app is provided by ${COMPANY} (“we”, “us”):</p>
    ${addressBlock()}
    <p>By installing or using the app you (“the merchant”, “you”) accept these Terms on behalf of the business that operates your Shopify store. If you do not agree, do not install the app, or uninstall it.</p>
    <h2>1. The service</h2>
    <p>The app lets you monitor storefront traffic and, on a paid plan, block visits that match rules you create. In particular, the app:</p>
    <ul>
      <li>evaluates visits against country, IP, ASN, bot, and custom rules you configure;</li>
      <li>can show a restriction page, or on Pro a page or redirect you design;</li>
      <li>shows recent events and analytics for the retention period of your plan;</li>
      <li>on Pro, can publish Cloudflare edge rules after a live check confirms they reject a matching request before it reaches Shopify.</li>
    </ul>
    <p>The standard theme embed runs after Shopify has received the request. It does not promise that a blocked visitor never reached Shopify, and it does not change Shopify’s own analytics. We may improve or change features. We will not remove a core feature of a paid plan without telling you in the app or by email first.</p>
    <h2>2. Your responsibility</h2>
    <p>The app is a tool. <strong>It does not give legal advice, and using it does not by itself make a block lawful</strong> in every country you sell to.</p>
    <ul>
      <li>You choose the rules, the visitors they affect, and the message blocked visitors see.</li>
      <li>You are responsible for any privacy notice your store must give about traffic controls, and for keeping credentials such as a Cloudflare token accurate.</li>
      <li>You must not use the app to discriminate unlawfully or to block traffic you are not allowed to block.</li>
    </ul>
    <h2>3. Plans, billing, and trial</h2>
    <ul>
      <li><strong>Billing through Shopify.</strong> Paid plans are the plans published for this app in Shopify. Shopify charges them on your store invoice. We never see or store your payment details.</li>
      <li><strong>Prices.</strong> Free is $0 and does not block traffic. Starter is $28 per month. Pro is $79 per month. Paid plans include a 7-day trial, shown before you approve the charge. Prices exclude taxes Shopify adds.</li>
      <li><strong>Changing plans.</strong> You change plans on Shopify’s pricing page, opened from the app. Shopify applies its own proration rules.</li>
      <li><strong>Refunds.</strong> Except where the law or Shopify’s policies require it, charges are not refunded by us for unused time in a billing period.</li>
    </ul>
    <h2>4. Cancellation and termination</h2>
    <ul>
      <li><strong>You can cancel by uninstalling the app</strong> (Shopify admin: Settings, then Apps). The subscription stops with Shopify when you uninstall.</li>
      <li>We may suspend access if you seriously breach these Terms, use the app unlawfully, or if Shopify removes the app or the store. Where it is reasonable, we will warn you first.</li>
      <li>We may stop offering the app by giving you at least 30 days’ notice.</li>
    </ul>
    <h2>5. Your data</h2>
    <ul>
      <li>You keep the rights in your store’s data. We use it only to provide the app, as described in the <a href="/privacy">Privacy Policy</a>.</li>
      <li>When you uninstall, access to the store ends. When Shopify sends the shop deletion webhook, we permanently delete the data we hold for that store. <strong>Export anything you need before you uninstall.</strong></li>
    </ul>
    <h2>6. Acceptable use</h2>
    <p>You must not:</p>
    <ul>
      <li>use the app for anything unlawful;</li>
      <li>try to access another store’s data, or disrupt or overload the service;</li>
      <li>copy, resell, or reverse-engineer the app, except where the law allows it;</li>
      <li>put unlawful or misleading content on the restriction page.</li>
    </ul>
    <h2>7. Availability and support</h2>
    <p>We aim to keep the app available, but we do not guarantee uninterrupted or error-free operation. The app depends on Shopify and, if you enable it, on Cloudflare. Support is provided by email at ${mailLink()}.</p>
    <h2>8. Intellectual property</h2>
    <p>We own the app, its code, and its default content. While you use the app we grant you a non-exclusive, non-transferable right to use it for your Shopify store. You keep the rights to content you enter, such as restriction-page text, and you let us use it only to run the app for you.</p>
    <h2>9. Warranties</h2>
    <p>The app is provided “as is” and “as available”. To the extent the law allows, we do not warrant that the app will meet a particular legal requirement or that every matching visit will be stopped before it reaches Shopify.</p>
    <h2>10. Limitation of liability</h2>
    <ul>
      <li>To the extent the law allows, our total liability in connection with these Terms in any 12-month period is limited to the fees you paid for the app in those 12 months. If you used only the Free plan, that amount is zero.</li>
      <li>We are not liable for indirect or consequential loss, lost profits, lost data you could have exported, or failures of Shopify or other services outside our control.</li>
      <li>Nothing in these Terms limits liability that cannot legally be limited, including liability for intent, gross negligence, or death or personal injury caused by negligence.</li>
    </ul>
    <h2>11. Changes to these Terms</h2>
    <p>We may update these Terms. If a change is material, we will tell you in the app or by email before it applies. If you keep using the app after that, the updated Terms apply. If you do not agree, uninstall the app.</p>
    <h2>12. Governing law</h2>
    <p>These Terms are governed by the laws of India. The courts of Sahibzada Ajit Singh Nagar, Punjab, India have jurisdiction, except where a mandatory consumer or local law gives you a different forum that cannot be waived.</p>
    <h2>13. General</h2>
    <ul>
      <li>These Terms and the <a href="/privacy">Privacy Policy</a> are the agreement between you and us about the app. Shopify’s own terms also apply to your use of Shopify.</li>
      <li>If any part of these Terms is invalid, the rest stays in effect.</li>
      <li>You may not transfer these Terms without our consent. We may transfer them to a successor of the business.</li>
    </ul>
    <h2>14. Contact</h2>
    <p>Questions about these Terms: ${mailLink()}</p>
    ${addressBlock()}`,
  );
}

import Script from "next/script";

// Google Tag Manager container for the store. A GTM id is public (it is in the
// page source of every site that uses GTM), so it is fine to keep it in code.
// Google Analytics (GA4) is added INSIDE the GTM container, not in this code.
export const GTM_ID = "GTM-WBNC3X3Q";

/**
 * Google's standard GTM snippet, loaded after the page is interactive.
 * It first puts "gtm.start" / "gtm.js" in window.dataLayer (that is what makes
 * "All Pages" triggers fire), then loads the container.
 * Do not also call initGtm() from lib/analytics/gtm.ts, or the container loads twice.
 */
export function GtmScript() {
  return (
    <Script id="gtm" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
    </Script>
  );
}

/** For visitors with JavaScript switched off. Goes right after <body>. */
export function GtmNoScript() {
  return (
    <noscript>
      <iframe
        src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
        height="0"
        width="0"
        style={{ display: "none", visibility: "hidden" }}
        title="Google Tag Manager"
      />
    </noscript>
  );
}

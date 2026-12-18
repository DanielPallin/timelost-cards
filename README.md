# Timelost Cards

A headless Shopify store for collectible cards: historic, occult, mythological and legendary figures, sold as theme packs of ten cards and as booster packs. Built for assignment 1 in the course *Utveckling mot e-handel*.

- Live site: https://timelost-cards.vercel.app
- Admin Control Panel: https://timelost-cards.vercel.app/admin (login required)
- Log: https://timelost-cards.vercel.app/logs (login required)
- Digital companion (a separate project): https://time-lost-sagas.vercel.app

Demo admin access for the course is given in the submission text, not in this repository.

## Why Shopify

I chose Shopify because it is a platform I have seen in a lot of stores and it seems easy to work with and easy to keep up to date. Products, prices, stock and pictures are managed in a ready-made admin, and the Admin API lets me build my own tools on top of it. That let me spend my time on the parts that are mine: a headless storefront with its own design, an Admin Control Panel with batch tools, and a log of everything the tools do.

## Focus

I have focused on making the Admin Control Panel as good as possible, so that people who are not technical can use it. The batch tools show a preview before anything is changed, and every action is written to a log.

There are still improvements to make, and since it is Christmas I will see how much time I have before the deadline. The limits below are ideas for the admin that may or may not be done by then.

The deployed site on Vercel, the batch tools with their log and Analytics through Tag Manager are all in place on the live site.

## Assignment requirements

### Grade G

| Requirement | How it is met | Where to look |
| --- | --- | --- |
| Free e-commerce platform, products administered in its admin | Shopify. Products, prices, stock and pictures are managed in the Shopify admin | `/store` reads them live from Shopify |
| Own theme (headless) | The whole storefront is a custom Next.js app with its own dark design: home page, store, product pages and a 404 page | `src/app/`, `src/app/globals.css` |
| Google Analytics through Google Tag Manager | GTM container `GTM-WBNC3X3Q` is loaded on every page and GA4 is set up inside the container, not in the code. The shop pushes `view_item`, `add_to_cart` and `begin_checkout` (with item, price and value) to the data layer and a GA4 event tag sends them | `src/components/GoogleTagManager.tsx`, `src/lib/analytics/` |
| One function integrated through an API or code | The Admin Control Panel changes products in Shopify through the Shopify Admin GraphQL API | `src/lib/shopify-admin.ts`, `src/app/admin/` |
| Deployed | Vercel | the live site above |

### Grade VG

| Requirement | How it is met | Where to look |
| --- | --- | --- |
| The function logs everything it does, checkable on its own URL | Every admin action is written to a log before Shopify is changed. The log is shown at `/logs` | `/logs`, `/logs/[runId]`, `src/lib/batch-log.ts` |
| Batch function where the admin chooses what to change and how | Three batch tools on the control panel: prices, stock, and category/tags/status | `/admin`, `src/lib/price-ops.ts`, `src/lib/stock-ops.ts`, `src/lib/product-batch-ops.ts` |

## Try it in two minutes

1. Open the live site, go to `/store` and open a product. **Buy now** continues in Shopify's checkout. Do not complete a purchase. If Shopify asks for the storefront password, it is in the ItsLearning turn-in text.
2. Sign in at `/login` with the demo admin from the ItsLearning turn-in text.
3. On `/admin`, tick two or three products, open the price tool, pick a percentage, check the preview and apply it.
4. Open `/logs` and the newest run. Every product is listed with its old and new price.
5. Set the prices back the same way. That run is logged too.

## The Admin Control Panel

Sign in at `/login`, or `/admin`. It lists every product in Shopify. Tick the products to change, pick a tool, check the preview and apply.

Batch tools (each one shows old and new values before anything is sent):

- **Prices**: change by percent, by an amount, or set an exact price.
- **Stock**: add or remove units, or set an exact number.
- **Category, tags and status**: move products to a category, add or remove a tag, or set Active, Draft or Archived.

Single product tools (`/admin/products/new`, `/admin/products/[id]`): add a product, edit title, category, tags and status, add pictures by web address or upload, remove pictures, and delete the product.

## The log

- `/logs` lists every run: who ran it, when, which tool, what was asked and the result (completed, partial or failed). `/logs/[runId]` shows one entry per product or variant with the old value, the new value and whether it worked.
- The run is written to the log first. If the log cannot be written, nothing is changed in Shopify.
- Only admins can read the log. The browser cannot change it. Only the server writes to it, with the Supabase secret key.
- Tables: `batch_runs` and `batch_log_entries` in `supabase/schema.sql`.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Shopify Admin GraphQL API, Supabase (login, admin role and log), Google Tag Manager with Google Analytics 4, Vercel.

## Run it yourself

You need Node.js 20 or newer, a Shopify store and a Supabase project.

1. `npm install`
2. Create `.env.local` with the variables below.
3. `npm run dev` and open http://localhost:3000

| Variable | What it is |
| --- | --- |
| `SHOPIFY_STORE_DOMAIN` | The store's `something.myshopify.com` address |
| `SHOPIFY_CLIENT_ID` | Client id of the Shopify app |
| `SHOPIFY_CLIENT_SECRET` | Client secret of the Shopify app |
| `SHOPIFY_API_VERSION` | Optional. Defaults to the version in `src/lib/shopify-admin.ts` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `SUPABASE_SECRET_KEY` | Supabase secret key. Server only, never prefix it with `NEXT_PUBLIC_` |
| `CRON_SECRET` | A random string that protects `/api/keep-alive` |

- **Shopify**: create an app with the client credentials grant and the scopes `read_products`, `write_products`, `read_inventory` and `write_inventory`. Picture upload may need extra file permissions. Adding a picture by web address works without them.
- **Supabase**: run `supabase/schema.sql` in the SQL editor, create a user under Authentication, then make it an admin with `update public.profiles set role = 'admin' where email = 'the-admin-email';`
- **Vercel**: add the same variables and redeploy. `vercel.json` has a daily cron job that calls `/api/keep-alive` so the free Supabase project is not paused.
- **Google Tag Manager**: add a Google Analytics tag with your own measurement id and a GA4 event tag for `view_item`, `add_to_cart` and `begin_checkout` in the container, then publish it.

## Limits

Ideas for later (may or may not be done before the deadline):

- Stock is not set for products created in the admin. Use the stock tool or Shopify.
- Descriptions and picture order are edited in Shopify.

Left out on purpose:

- Checkout, payment and orders are handled by Shopify.
- There is no cookie-consent banner.

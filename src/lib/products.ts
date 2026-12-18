import { shopifyAdminFetch } from "@/lib/shopify-admin";
import type { Product } from "@/types/shopify";

interface ProductsResponse {
  products: {
    nodes: Product[];
  };
}

export async function getActiveProducts(): Promise<Product[]> {
  const query = `
    query GetActiveProducts {
      products(first: 24, query: "status:active") {
        nodes {
          id
          title
          handle
          description
          tags
          status
          featuredMedia {
            preview {
              image {
                url
                altText
              }
            }
          }
          priceRangeV2 {
            minVariantPrice {
              amount
              currencyCode
            }
          }
          variants(first: 10) {
            nodes {
              id
              title
              price
              inventoryQuantity
            }
          }
        }
      }
    }
  `;

  const data = await shopifyAdminFetch<ProductsResponse>(query);
  return data.products.nodes;
}

// The two packs shown next to the Gift Card on the home page. These are Shopify
// handles (the last part of a product's URL). Change them to feature other packs.
// If a handle is not found, other active products fill the gap.
const FEATURED_PACK_HANDLES = ["time-lost-greek-pack", "time-lost-nordic-pack"];

function isGiftCard(product: Product): boolean {
  return (
    /gift\s*card/i.test(product.title) ||
    product.tags.some((tag) => /gift\s*card/i.test(tag))
  );
}

/** Two featured packs followed by the Gift Card (fewer if the store has fewer). */
export async function getFeaturedProducts(): Promise<Product[]> {
  const all = await getActiveProducts();
  const giftCard = all.find(isGiftCard);
  const others = all.filter((p) => !isGiftCard(p));

  const packs: Product[] = [];
  for (const handle of FEATURED_PACK_HANDLES) {
    const match = others.find((p) => p.handle === handle);
    if (match) packs.push(match);
  }
  for (const candidate of others) {
    if (packs.length >= FEATURED_PACK_HANDLES.length) break;
    if (!packs.includes(candidate)) packs.push(candidate);
  }

  return giftCard ? [...packs, giftCard] : packs;
}

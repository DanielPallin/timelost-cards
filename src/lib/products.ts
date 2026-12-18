import { cache } from "react";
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

// Shopify handles of the two packs shown next to the Gift Card.
// Other active products fill the gap if a handle is not found.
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

export interface ProductPageImage {
  id: string;
  alt: string | null;
  preview: { image: { url: string; altText: string | null; width: number; height: number } | null } | null;
}

export interface ProductPageVariant {
  id: string;
  title: string;
  price: string;
  inventoryQuantity: number | null;
  inventoryPolicy: string;
  inventoryItem: { tracked: boolean } | null;
}

export interface ProductPageData {
  id: string;
  title: string;
  handle: string;
  description: string;
  tags: string[];
  status: string;
  productType: string;
  media: { nodes: ProductPageImage[] };
  priceRangeV2: { minVariantPrice: { amount: string; currencyCode: string } };
  variants: { nodes: ProductPageVariant[] };
}

const HANDLE = /^[a-z0-9][a-z0-9-]{0,254}$/;

/** One active product by its handle (the last part of its URL), or null. Cached for the length of one request. */
export const getProductByHandle = cache(async (handle: string): Promise<ProductPageData | null> => {
  if (!HANDLE.test(handle)) return null;

  const query = `
    query GetProductByHandle($query: String!) {
      products(first: 1, query: $query) {
        nodes {
          id
          title
          handle
          description
          tags
          status
          productType
          media(first: 8) {
            nodes {
              id
              alt
              preview {
                image {
                  url
                  altText
                  width
                  height
                }
              }
            }
          }
          priceRangeV2 {
            minVariantPrice {
              amount
              currencyCode
            }
          }
          variants(first: 50) {
            nodes {
              id
              title
              price
              inventoryQuantity
              inventoryPolicy
              inventoryItem {
                tracked
              }
            }
          }
        }
      }
    }
  `;

  const data = await shopifyAdminFetch<{ products: { nodes: ProductPageData[] } }>(query, {
    query: `handle:${handle} status:active`,
  });
  const product = data.products.nodes[0];
  return product && product.handle === handle && product.status === "ACTIVE" ? product : null;
});

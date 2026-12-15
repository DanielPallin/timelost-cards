// src/lib/admin-products.ts
// Server-only loader for the Batch Admin tool. Unlike products.ts (storefront,
// active products only) this returns every product in every status, with the
// fields the batch operations need: price, stock, product type and tags.

import { shopifyAdminFetch } from "@/lib/shopify-admin";

export interface AdminVariant {
  id: string;
  title: string;
  price: string;
  inventoryQuantity: number | null;
  tracked: boolean;
}

export interface AdminProduct {
  id: string;
  title: string;
  handle: string;
  status: string; // ACTIVE | DRAFT | ARCHIVED
  productType: string;
  tags: string[];
  variants: AdminVariant[];
  hasMoreVariants: boolean;
}

export interface AdminCatalog {
  currencyCode: string;
  products: AdminProduct[];
  truncated: boolean; // true if we stopped at MAX_PRODUCTS
}

interface AdminProductsResponse {
  shop: { currencyCode: string };
  products: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: Array<{
      id: string;
      title: string;
      handle: string;
      status: string;
      productType: string;
      tags: string[];
      variants: {
        pageInfo: { hasNextPage: boolean };
        nodes: Array<{
          id: string;
          title: string;
          price: string;
          inventoryQuantity: number | null;
          inventoryItem: { tracked: boolean } | null;
        }>;
      };
    }>;
  };
}

// Small pages keep us well under Shopify's per-query cost limit (1000 points).
const PAGE_SIZE = 25;
const MAX_PRODUCTS = 250;

const QUERY = `
  query AdminProducts($first: Int!, $after: String) {
    shop {
      currencyCode
    }
    products(first: $first, after: $after, sortKey: TITLE) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        id
        title
        handle
        status
        productType
        tags
        variants(first: 10) {
          pageInfo {
            hasNextPage
          }
          nodes {
            id
            title
            price
            inventoryQuantity
            inventoryItem {
              tracked
            }
          }
        }
      }
    }
  }
`;

export async function getAdminCatalog(): Promise<AdminCatalog> {
  const products: AdminProduct[] = [];
  let currencyCode = "";
  let after: string | null = null;
  let truncated = false;

  while (true) {
    const data: AdminProductsResponse =
      await shopifyAdminFetch<AdminProductsResponse>(QUERY, {
        first: PAGE_SIZE,
        after,
      });

    currencyCode = data.shop.currencyCode;

    for (const node of data.products.nodes) {
      products.push({
        id: node.id,
        title: node.title,
        handle: node.handle,
        status: node.status,
        productType: node.productType,
        tags: node.tags,
        hasMoreVariants: node.variants.pageInfo.hasNextPage,
        variants: node.variants.nodes.map((v) => ({
          id: v.id,
          title: v.title,
          price: v.price,
          inventoryQuantity: v.inventoryQuantity,
          tracked: v.inventoryItem?.tracked ?? false,
        })),
      });
    }

    const { hasNextPage, endCursor } = data.products.pageInfo;
    if (!hasNextPage) break;
    if (products.length >= MAX_PRODUCTS) {
      truncated = true;
      break;
    }
    after = endCursor;
  }

  return { currencyCode, products, truncated };
}

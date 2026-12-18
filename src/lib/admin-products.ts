// Server-only loader for the admin panel: every product in every status, with the fields the batch and edit tools need.

import { shopifyAdminFetch } from "@/lib/shopify-admin";

/** How many are available to sell at ONE location. */
export interface AdminInventoryLevel {
  locationId: string;
  available: number;
}

export interface AdminVariant {
  id: string;
  title: string;
  price: string;
  inventoryQuantity: number | null;
  tracked: boolean;
  /** Needed to change the stock. Null if Shopify gave none. */
  inventoryItemId: string | null;
  /** Stock per location (at most 2 are loaded, see hasMoreLevels). */
  levels: AdminInventoryLevel[];
  hasMoreLevels: boolean;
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
          inventoryItem: {
            id: string;
            tracked: boolean;
            inventoryLevels: {
              pageInfo: { hasNextPage: boolean };
              nodes: Array<{
                location: { id: string };
                quantities: Array<{ name: string; quantity: number }>;
              }>;
            };
          } | null;
        }>;
      };
    }>;
  };
}

// Small pages keep us well under Shopify's per-query cost limit (1000 points).
// Each product asks for up to 10 variants, each with its stock per location.
const PAGE_SIZE = 5;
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
              id
              tracked
              inventoryLevels(first: 2) {
                pageInfo {
                  hasNextPage
                }
                nodes {
                  location {
                    id
                  }
                  quantities(names: ["available"]) {
                    name
                    quantity
                  }
                }
              }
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
          inventoryItemId: v.inventoryItem?.id ?? null,
          levels: (v.inventoryItem?.inventoryLevels.nodes ?? []).map((level) => ({
            locationId: level.location.id,
            available: level.quantities.find((q) => q.name === "available")?.quantity ?? 0,
          })),
          hasMoreLevels: v.inventoryItem?.inventoryLevels.pageInfo.hasNextPage ?? false,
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

export interface AdminProductDetails {
  id: string;
  title: string;
  handle: string;
  productType: string;
  tags: string[];
  status: string; // ACTIVE | DRAFT | ARCHIVED
}

const PRODUCT_QUERY = `
  query AdminProduct($id: ID!) {
    product(id: $id) {
      id
      title
      handle
      productType
      tags
      status
    }
  }
`;

/** Null when Shopify has no product with this id. */
export async function getAdminProduct(id: string): Promise<AdminProductDetails | null> {
  const data = await shopifyAdminFetch<{ product: AdminProductDetails | null }>(PRODUCT_QUERY, { id });
  return data.product;
}

const PRODUCT_TYPES_QUERY = `
  query ProductTypes {
    productTypes(first: 250) {
      nodes
    }
  }
`;

/** Categories already used in the store, for the suggestions in the edit form. Empty if the lookup fails. */
export async function getProductTypes(): Promise<string[]> {
  try {
    const data = await shopifyAdminFetch<{ productTypes: { nodes: string[] } }>(PRODUCT_TYPES_QUERY, {});
    return data.productTypes.nodes.filter((type) => type.trim() !== "").sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export interface AdminProductImage {
  id: string;
  alt: string | null;
  /** UPLOADED, PROCESSING, READY or FAILED. Shopify prepares new pictures in the background. */
  status: string;
  /** Null while Shopify is still processing the picture, and for media that is not a picture. */
  url: string | null;
  type: string; // IMAGE, VIDEO, EXTERNAL_VIDEO or MODEL_3D
}

const PRODUCT_MEDIA_QUERY = `
  query AdminProductMedia($id: ID!) {
    product(id: $id) {
      id
      media(first: 50) {
        nodes {
          id
          alt
          status
          mediaContentType
          preview {
            image {
              url
            }
          }
        }
      }
    }
  }
`;

interface ProductMediaResponse {
  product: {
    id: string;
    media: {
      nodes: Array<{
        id: string;
        alt: string | null;
        status: string;
        mediaContentType: string;
        preview: { image: { url: string } | null } | null;
      }>;
    };
  } | null;
}

/** The first 50 pictures of a product, in the order the store shows them. Null when the product does not exist. */
export async function getProductMedia(id: string): Promise<AdminProductImage[] | null> {
  const data = await shopifyAdminFetch<ProductMediaResponse>(PRODUCT_MEDIA_QUERY, { id });
  if (!data.product) return null;
  return data.product.media.nodes.map((node) => ({
    id: node.id,
    alt: node.alt,
    status: node.status,
    url: node.preview?.image?.url ?? null,
    type: node.mediaContentType,
  }));
}

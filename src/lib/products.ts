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
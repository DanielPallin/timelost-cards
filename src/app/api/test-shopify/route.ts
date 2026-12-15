// src/app/api/test-shopify/route.ts
import { NextResponse } from "next/server";
import { shopifyAdminFetch } from "@/lib/shopify-admin";

interface TestResponse {
  shop: {
    name: string;
  };
  // Which Admin API permissions this app has been granted (read_products, write_products, ...)
  currentAppInstallation: {
    accessScopes: Array<{ handle: string }>;
  };
  products: {
    nodes: Array<{
      id: string;
      title: string;
      tags: string[];
    }>;
  };
}

export async function GET() {
  try {
    const query = `
      query {
        shop {
          name
        }
        currentAppInstallation {
          accessScopes {
            handle
          }
        }
        products(first: 10) {
          nodes {
            id
            title
            tags
          }
        }
      }
    `;

    const data = await shopifyAdminFetch<TestResponse>(query);
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
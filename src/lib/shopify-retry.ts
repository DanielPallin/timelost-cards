// SERVER ONLY. Shared by the batch actions.
import { shopifyAdminFetch } from "@/lib/shopify-admin";

/**
 * Calls Shopify and tries again (up to 3 times) ONLY when Shopify answers
 * "throttled". A throttled call has not changed anything, so repeating it is safe.
 */
export async function shopifyWithRetry<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await shopifyAdminFetch<T>(query, variables);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (attempt >= 3 || !/throttled/i.test(message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
}

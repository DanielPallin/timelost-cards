export interface ProductVariant {
  id: string;
  title: string;
  price: string;
  inventoryQuantity: number;
}

export interface Product {
  id: string;
  title: string;
  handle: string;
  description: string;
  tags: string[];
  status: string;
  featuredMedia: {
    preview: {
      image: {
        url: string;
        altText: string | null;
      } | null;
    } | null;
  } | null;
  priceRangeV2: {
    minVariantPrice: {
      amount: string;
      currencyCode: string;
    };
  };
  variants: {
    nodes: ProductVariant[];
  };
}
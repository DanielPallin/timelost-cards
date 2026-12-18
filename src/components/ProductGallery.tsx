"use client";

import Image from "next/image";
import { useState } from "react";

interface GalleryImage {
  id: string;
  url: string;
  alt: string;
  width: number;
  height: number;
}

export function ProductGallery({ images, title }: { images: GalleryImage[]; title: string }) {
  const [selectedId, setSelectedId] = useState(images[0]?.id ?? "");
  const selected = images.find((image) => image.id === selectedId) ?? images[0];

  if (!selected) {
    return (
      <div className="flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-card border border-line bg-linear-to-br from-crimson-900 via-surface to-void">
        <span aria-hidden="true" className="font-display text-7xl text-crimson-700">
          &#9670;
        </span>
        <span className="sr-only">No picture of {title} yet</span>
      </div>
    );
  }

  return (
    <div>
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-card border border-line bg-void">
        <Image
          src={selected.url}
          alt={selected.alt}
          fill
          priority
          sizes="(min-width: 1024px) 560px, 100vw"
          className="object-cover"
        />
      </div>

      {images.length > 1 ? (
        <ul className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-5" aria-label={`Pictures of ${title}`}>
          {images.map((image, index) => (
            <li key={image.id}>
              <button
                type="button"
                onClick={() => setSelectedId(image.id)}
                aria-label={`Show picture ${index + 1} of ${images.length}`}
                aria-pressed={image.id === selected.id}
                className={`relative block aspect-square w-full overflow-hidden rounded-lg border bg-void transition ${
                  image.id === selected.id ? "border-crimson-500" : "border-line hover:border-crimson-700"
                }`}
              >
                <Image src={image.url} alt="" fill sizes="112px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

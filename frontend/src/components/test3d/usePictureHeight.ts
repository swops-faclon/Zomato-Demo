"use client";

import { useEffect, useState } from "react";
import { MODEL_W } from "@/services/dashboard/floorModel";

/** The height of a picture for a width of MODEL_W, from the picture itself; null until it is loaded (or with no picture). */
export function usePictureHeight(src: string | null): number | null {
  const [read, setRead] = useState<{ src: string; height: number } | null>(null);
  useEffect(() => {
    if (!src) return;
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (!gone && img.naturalWidth > 0) setRead({ src, height: (img.naturalHeight / img.naturalWidth) * MODEL_W });
    };
    img.src = src;
    return () => {
      gone = true;
    };
  }, [src]);
  return read && read.src === src ? read.height : null;
}

import type { CSSProperties, ReactNode } from "react";

/**
 * What an element shows: its value (`children`), or, for an element in Image mode of an added floor's EDIT table, its
 * image in the value's place. The image is fitted and never stretched, and takes the place the value has. `image`:
 * left out, the element is not in Image mode; null, it is, and no image is to be shown now.
 */
export function ElementPicture({ image, label, className = "", style, children }: { image: string | null | undefined; label: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  if (image === undefined) return <>{children}</>;
  if (image === null) return null;
  // eslint-disable-next-line @next/next/no-img-element -- an uploaded image, served by this app's API
  return <img src={image} alt={label} draggable={false} data-testid="element-image" className={`max-w-full object-contain ${className}`} style={style} />;
}

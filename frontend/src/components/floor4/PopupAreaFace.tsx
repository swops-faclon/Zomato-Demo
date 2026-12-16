import { ElementPicture } from "@/components/dashboard/ElementPicture";
import { AreaIconMark, BACKED, isBacked } from "@/components/icons/AreaIconMark";
import { iconPx, type AreaIcon, type IconPosition } from "@/services/dashboard/areaIcon";

/** The frame of an area of a pop-up, around its face. */
export const AREA_FRAME = "flex flex-col items-center justify-center overflow-hidden rounded border border-[#2F55D4]/50 bg-white/85 px-1 text-center leading-tight";

/** What an area shows, in an area of `w` by `h` px on the screen. */
export interface Face {
  label: string;
  w: number;
  h: number;
  /** The value as text; null: the area has none. */
  value: string | null;
  /** Its image; null: it shows an image and has none now; undefined: it shows no image. */
  picture: string | null | undefined;
  /** The time of a lowest or highest reading. */
  at?: string;
}

/** The sizes of the texts of an area: they follow its height. */
const texts = ({ h }: Pick<Face, "h">) => {
  const font = Math.max(10, Math.min(22, h * 0.3));
  return { font, name: Math.max(9, font * 0.55), time: Math.max(9, font * 0.45) };
};
/** A low area has no room for its name beside an image. */
const isNamed = ({ picture, h }: Pick<Face, "picture" | "h">) => !picture || h >= 34;

/** Where an icon stands: where it was put, or at a side of the whole area. */
type Place = IconPosition | "left" | "right";

/**
 * The icon as the area has room for it: in the size that was picked, or as much smaller as it must be so that the name
 * and the value stay whole. An area too low for a line of its own above the name has the icon before the name; one that
 * is too low even for its texts has it at their side, where it takes no height from them.
 */
export function fitIcon(icon: AreaIcon, face: Face): { px: number; position: Place } {
  const { w, h, value, picture, at } = face;
  const { font, name, time } = texts(face);
  const LINE = 1.25;
  const inner = h - 2;
  const title = isNamed(face) ? name * LINE : 0;
  // An image keeps at least half of the area.
  const shown = picture ? inner / 2 : value !== null ? font * LINE : 0;
  const last = at ? time * LINE : 0;
  const factor = isBacked(icon) ? BACKED : 1;
  const within = (high: number, wide: number) => Math.max(6, Math.min(iconPx(icon.iconSize), high / factor, wide / factor));
  let position = icon.iconPosition ?? "before-title";
  const above = inner - title - shown - last;
  if (above < 0) return { position: position === "after-title" || position === "right-of-value" ? "right" : "left", px: within(inner, w * 0.3) };
  if (position === "above-title" && above / factor < 10) position = "before-title";
  // With no name to stand beside, it stands beside the image.
  if (!title && position !== "right-of-value") position = position === "after-title" ? "right-of-value" : "left-of-value";
  if (position === "above-title") return { position, px: within(above, w - 12) };
  if (position === "before-title" || position === "after-title") return { position, px: within(Math.max(inner - shown - last, title), w * 0.45) };
  return { position, px: within(Math.max(inner - title - last, shown), w * 0.45) };
}

/**
 * What stands in an area of a pop-up: its name, its value or image, and its icon. One drawing for the pop-up and for the
 * preview of the icon selector, so an icon is seen before it is applied as it will be. An area with no icon is drawn
 * exactly as it is without this setting.
 */
export function PopupAreaFace({ icon, testId, ...face }: Face & { /** The area: its icon is taken from it. */ icon: AreaIcon; /** Of the icon. */ testId?: string }) {
  const { label, value, picture, at } = face;
  const { font, name, time } = texts(face);
  const fit = icon.icon && icon.iconEnabled ? fitIcon(icon, face) : null;
  const mark = fit ? <AreaIconMark icon={icon} px={fit.px} testId={testId} /> : null;
  const beside = (where: "title" | "value") => !!fit && fit.position.endsWith(where) && fit.position !== "above-title";
  const before = fit?.position === "before-title" || fit?.position === "left-of-value" || fit?.position === "left";

  const title = isNamed(face) ? <span className={`max-w-full truncate text-[#646465] ${picture ? "shrink-0" : ""}`} style={{ fontSize: name }}>{label}</span> : null;
  const image = <ElementPicture image={picture} label={label} className={beside("value") ? "h-full min-w-0 flex-1" : "min-h-0 w-full flex-1"}>{null}</ElementPicture>;
  const figure = value !== null ? <span className="max-w-full truncate font-semibold" style={{ fontSize: font }}>{value}</span> : null;
  const lines = (
    <>
      {fit?.position === "above-title" ? mark : null}
      {beside("title") ? (
        <span className="flex max-w-full shrink-0 items-center justify-center" style={{ gap: 4 }}>
          {before ? mark : null}
          {title}
          {before ? null : mark}
        </span>
      ) : (
        title
      )}
      {beside("value") ? (
        <span className={`flex max-w-full items-center justify-center ${picture ? "min-h-0 w-full flex-1" : "shrink-0"}`} style={{ gap: 4 }}>
          {before ? mark : null}
          {image}
          {figure}
          {before ? null : mark}
        </span>
      ) : (
        <>
          {image}
          {figure}
        </>
      )}
      {at ? <span className="max-w-full truncate text-[#646465]" style={{ fontSize: time }}>{at}</span> : null}
    </>
  );
  if (fit?.position !== "left" && fit?.position !== "right") return lines;
  return (
    <span className="flex h-full max-w-full items-center justify-center" style={{ gap: 4 }}>
      {before ? mark : null}
      <span className="flex h-full min-w-0 flex-col items-center justify-center">{lines}</span>
      {before ? null : mark}
    </span>
  );
}

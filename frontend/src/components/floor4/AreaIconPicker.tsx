"use client";

import { useState } from "react";
import { IconPicker } from "@/components/icons/IconPicker";
import { iconPx, type AreaIcon } from "@/services/dashboard/areaIcon";
import type { AreaDraft } from "./areaDraft";
import { AREA_FRAME, fitIcon, PopupAreaFace, type Face } from "./PopupAreaFace";

/** How large the pop-up draws its layout image on this screen (the spaces of ElementPopupView, which follow the page's text size). */
function popupScale(size: { w: number; h: number }) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return Math.min((Math.min(1400, window.innerWidth - 2 * rem) - 2.5 * rem) / size.w, (window.innerHeight - 5.25 * rem - 41) / size.h);
}

/** The icon selector of an area of a pop-up, with the area as the pop-up will show it: its size, its name and its image. */
export function AreaIconPicker({ area, size, api, onApply, onClose }: { area: AreaDraft; /** Of the layout image. */ size: { w: number; h: number }; api: string; onApply: (icon: AreaIcon) => void; onClose: () => void }) {
  const [k] = useState(() => popupScale(size));
  const { map } = area;
  const file = map.on && map.kind === "image" ? map.image : null;
  const [w, h] = [area.box.w * k, area.box.h * k];
  const face: Face = { label: area.label, w, h, value: file ? null : "--", picture: file ? `${api}/element-image?${new URLSearchParams({ file })}` : undefined };
  return (
    <IconPicker
      name={area.label || "Area"}
      icon={area}
      onApply={onApply}
      onClose={onClose}
      preview={(icon) => {
        const fit = icon.icon && icon.iconEnabled ? fitIcon(icon, face) : null;
        const small = fit && fit.px < iconPx(icon.iconSize) - 0.5;
        const aside = fit?.position === "left" || fit?.position === "right";
        const moved = aside ? `This card is too low for a line with an icon on this screen: the icon stands at its ${fit.position} side.` : fit && icon.iconPosition === "above-title" && fit.position !== "above-title" ? "This card is too low for an icon above the title: it stands beside it." : "";
        const room = small ? `The card has room for ${Math.round(fit.px)} px, so the icon is drawn that large.` : "";
        const note = !icon.icon ? "No icon: the card is as it was." : !fit ? "The icon is kept, and the card does not show it." : [moved, room].filter(Boolean).join(" ") || "As the pop-up shows it on this screen. The value is read when the pop-up opens.";
        return {
          card: (
            <div data-testid="ip-card" className={`${AREA_FRAME} max-w-full shrink`} style={{ width: w, height: Math.min(h, 180), background: "#FFFFFF" }}>
              <PopupAreaFace icon={icon} testId="ip-card-icon" {...face} />
            </div>
          ),
          note,
        };
      }}
    />
  );
}

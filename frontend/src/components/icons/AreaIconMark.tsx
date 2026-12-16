import { iconColorOf, isHexColor, type AreaIcon } from "@/services/dashboard/areaIcon";
import { ICONS } from "./icons";

/** How much larger the icon's background is than the icon. */
export const BACKED = 1.4;
export const isBacked = ({ iconBackground }: AreaIcon) => !!iconBackground && iconBackground !== "transparent";

/**
 * The icon of a pop-up's card, `px` large, in its colour and on its background. Every icon has the same line: 2 of
 * Lucide's 24 units, so all of them look alike at any size. The card's name says what it shows: the icon is not read out.
 */
export function AreaIconMark({ icon, px, testId }: { icon: AreaIcon; px: number; testId?: string }) {
  const Drawing = icon.icon ? ICONS[icon.icon] : undefined;
  if (!Drawing) return null;
  const backed = isBacked(icon);
  const outer = backed ? px * BACKED : px;
  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      data-icon={icon.icon}
      data-px={Math.round(px * 10) / 10}
      data-background={icon.iconBackground}
      className="inline-flex shrink-0 items-center justify-center"
      style={{ width: outer, height: outer, color: iconColorOf(icon.iconColor), ...(backed ? { borderRadius: outer * 0.22, background: isHexColor(icon.iconBackground) ? icon.iconBackground : "#FFFFFF", boxShadow: isHexColor(icon.iconBackground) ? undefined : "inset 0 0 0 1px #D5DBE3" } : {}) }}
    >
      <Drawing size={px} strokeWidth={2} />
    </span>
  );
}

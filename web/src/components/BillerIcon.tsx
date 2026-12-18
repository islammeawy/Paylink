import { Droplets, Smartphone, Wifi, Zap } from "lucide-react";
import type { BillerCategory } from "../types";
import { getBillerMeta } from "../utils/billers";

interface BillerIconProps {
  code: string;
  category?: BillerCategory;
  size?: "sm" | "md" | "lg";
}

export function BillerIcon({ code, category, size = "md" }: BillerIconProps) {
  const meta = getBillerMeta(code, category);
  const upper = code.toUpperCase();

  const boxSize =
    size === "sm"
      ? "h-10 w-10 rounded-xl"
      : size === "lg"
        ? "h-14 w-14 rounded-2xl"
        : "h-12 w-12 rounded-2xl";
  const iconSize =
    size === "sm" ? "h-5 w-5" : size === "lg" ? "h-7 w-7" : "h-6 w-6";

  let Icon = Smartphone;
  if (upper === "AQUACO" || category === "WATER") Icon = Droplets;
  else if (upper === "ELECTROCO" || category === "ELECTRICITY") Icon = Zap;
  else if (upper === "NETCO" || category === "INTERNET") Icon = Wifi;

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center ${boxSize} ${meta.accentBg} ${meta.accentText}`}
    >
      <Icon className={iconSize} />
    </div>
  );
}

import type { CommonViewProps, Material, Shape } from "scripting"

export function isLiquidGlassAvailable(): boolean {
  const major = Number.parseInt(Device.systemVersion.split(".")[0] ?? "0", 10)
  return major >= 26 && typeof UIGlass !== "undefined"
}

export function glassCapsuleProps(
  fallbackMaterial: Material = "thickMaterial",
  interactive = true,
): Partial<CommonViewProps> {
  if (isLiquidGlassAvailable()) {
    const glass = interactive
      ? UIGlass.regular().interactive(true)
      : UIGlass.regular()
    return {
      glassEffect: {
        glass,
        shape: { type: "capsule", style: "continuous" },
      },
    }
  }
  return {
    background: {
      style: fallbackMaterial,
      shape: { type: "capsule", style: "continuous" },
    },
  }
}

export function glassCardProps(
  shape: Shape,
  fallbackMaterial: Material = "regularMaterial",
  interactive = false,
): Partial<CommonViewProps> {
  if (isLiquidGlassAvailable()) {
    const glass = interactive
      ? UIGlass.regular().interactive(true)
      : UIGlass.regular()
    return {
      glassEffect: { glass, shape },
    }
  }
  return {
    background: {
      style: fallbackMaterial,
      shape,
    },
  }
}

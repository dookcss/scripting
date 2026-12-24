import { Device } from "scripting"

const majorVersion = Number((Device.systemVersion || "18").split(".")[0]) || 18

export const supportsTabBottomAccessory = majorVersion >= 26

export const supportsLiquidGlass = majorVersion >= 26

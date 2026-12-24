import { Script } from "scripting"
import { ExitButton } from "./exit_button"

export function screenNavigation(
  title: string,
  onExit?: () => void,
): Record<string, any> {

  if (Script.env !== "index") {
    return {
      navigationTitle: title,
      navigationBarTitleDisplayMode: "large" as const,
    }
  }
  const exit = onExit ?? (() => void Script.minimize())
  return {
    navigationTitle: title,
    navigationBarTitleDisplayMode: "large" as const,
    toolbar: { topBarLeading: [<ExitButton action={exit} />] },
  }
}

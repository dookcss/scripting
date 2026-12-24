import { LOGIN_EXPIRED_PROMPT } from "../core/config"
import { isLoginExpiredError } from "../core/music-rpc"

export { LOGIN_EXPIRED_PROMPT, isLoginExpiredError }

export function getRequestFailureMessage(error: unknown, fallback: string): string {
  return isLoginExpiredError(error) ? LOGIN_EXPIRED_PROMPT : fallback
}

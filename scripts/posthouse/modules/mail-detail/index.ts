export { useMailDetailController } from "./useMailDetailController"
export type {
  AiGuardResult,
  MailAiTask,
  MailDetailController,
  MailDetailState,
  MailViewMode,
} from "./useMailDetailController"

export {
  buildForwardDraft,
  buildReplyAllDraft,
  buildReplyDraft,
  withSuggestedBody,
} from "./replyDraftBuilder"
export type { ReplyDraft } from "./replyDraftBuilder"

export { useMailThreadController } from "./useMailThreadController"
export type {
  DetailDisplayMode,
  MailThreadController,
  MailThreadState,
} from "./useMailThreadController"

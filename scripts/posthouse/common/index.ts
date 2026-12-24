export {
  fail,
  isBusy,
  isRetryable,
  needsConfiguration,
  ok,
  toAppError,
} from "./result/appResult"
export type {
  AppError,
  AppErrorKind,
  AppFail,
  AppOk,
  AppResult,
  AsyncStatus,
} from "./result/appResult"

export { createRequestGuard } from "./async/requestGuard"
export type { RequestGuard } from "./async/requestGuard"

export {
  appendRecipientAddress,
  extractEmailAddress,
  formatAddressLabel,
  formatAddressList,
  formatAvatarChar,
  formatBytes,
  formatDueDate,
  formatMailDate,
  formatMailDateTime,
  isValidEmailAddress,
  parseRecipientChips,
  parseRecipients,
  removeRecipientAddress,
  validateRecipientList,
} from "./format"
export type { DisplayAddress } from "./format"

export {
  compareFolderRole,
  decodeImapUtf7,
  formatFolderName,
  resolveFolderRole,
} from "./mail/folderName"
export type { MailFolderRole } from "./mail/folderName"

export {
  buildReadableHtml,
  injectReaderStyles,
  resolveInlineImages,
  selectVisibleAttachments,
} from "./mail/htmlBody"
export type { InlineAttachment } from "./mail/htmlBody"

export {
  appendBlockSnippet,
  appendInlineSnippet,
  escapeHtml,
  markdownToHtml,
  normalizeLineBreaks,
  preserveMarkdownLineBreaks,
} from "./markdown"

export { base64ToBytes, bytesToBase64, extractFileName } from "./binary/base64"

export {
  decodeHtmlEntities,
  htmlToReadableText,
  normalizeText,
  truncateContent,
} from "./text"
export type { TruncatedContent } from "./text"

export {
  EmptyStateView,
  ErrorStateView,
  LoadingStateView,
} from "./ui/StateViews"

export { AvatarBadge, avatarInitial, pickAvatarColor } from "./ui/Avatar"
export {
  glassCapsuleProps,
  glassCardProps,
  isLiquidGlassAvailable,
} from "./ui/glass"
export { TagBadge } from "./ui/TagBadge"
export type { TagBadgeTone } from "./ui/TagBadge"

export {
  resolveAttachmentGlyph,
  safeAttachmentFileName,
} from "./ui/attachmentGlyph"
export type { AttachmentGlyph } from "./ui/attachmentGlyph"

export { ToolRail } from "./ui/ToolRail"
export type { RailAction, RailEdge } from "./ui/ToolRail"
export {
  TOOL_RAIL_BOTTOM_INSET,
  TOOL_RAIL_CONTENT_RESERVE,
  TOOL_RAIL_HANDLE_HEIGHT,
  TOOL_RAIL_HANDLE_WIDTH,
} from "./ui/toolRailMetrics"

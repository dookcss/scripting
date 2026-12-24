export {
  listAccounts,
  findAccount,
  getActiveAccount,
  getActiveAccountId,
  setActiveAccountId,
  upsertAccount,
  removeAccount,
} from "./account/accountRepository"
export type { AccountDraft } from "./account/accountRepository"

export {
  getAccountPassword,
  saveAccountPassword,
  removeAccountPassword,
  hasAccountPassword,
} from "./account/credentialStore"

export {
  getRelaySettings,
  saveRelaySettings,
  getAiProviderSettings,
  saveAiProviderSettings,
  getTranslationSettings,
  saveTranslationSettings,
  isAiProviderConfigured,
} from "./settings/settingsRepository"
export {
  AI_DEFAULTS,
  AI_TIMEOUT_RANGE,
  RELAY_DEFAULTS,
  RELAY_TIMEOUT_RANGE,
  TRANSLATION_DEFAULTS,
  clampTimeout,
  normalizeBaseUrl,
} from "./settings/settingsTypes"
export type {
  AiProviderSettings,
  ProxyMode,
  RelaySettings,
  TranslationEngineId,
  TranslationSettings,
} from "./settings/settingsTypes"

export {
  checkRelayReady,
  resolveRelayChannel,
  resolveRelayTarget,
  shouldUseWorker,
} from "./relay/relayPolicy"
export type { RelayChannel, RelayTarget } from "./relay/relayPolicy"

export {
  applyMailAction,
  fetchFolders,
  fetchMessageDetail,
  fetchMessages,
  sendMail,
  testConnection,
} from "./mail/mailGateway"

export {
  collectMessageThreadIds,
  collectParticipantEmails,
  createThreadMessageItem,
  detectRichHtml,
  extractQuotedThreadFallbacks,
  extractReplyText,
  hasMultipleSenders,
  isDetailRelatedToThread,
  isMailFromSelf,
  isSummaryCandidateForThread,
  normalizeMailSubject,
  parseMailTimestamp,
  parseMessageIdList,
  resolveQuickReplyTarget,
  resolveReplyRecipientLabel,
  shouldShowThreadTimeDivider,
  sortAndDedupeThreadItems,
} from "./mail/threadExtractor"
export type {
  ExtractedReplyContent,
  ThreadMessageItem,
  ThreadMessageStatus,
} from "./mail/threadExtractor"

export {
  clearAttachmentCache,
  ensureAttachmentPreviewPath,
  getAttachmentCacheStats,
  hydrateInlineAttachments,
  persistMailAttachmentsToDisk,
  pruneAttachmentCache,
  readAttachmentBase64Sync,
} from "./mail/attachmentCache"
export type {
  AttachmentCacheStats,
  AttachmentScope,
} from "./mail/attachmentCache"

export {
  readThreadCache,
  writeThreadCache,
} from "./mail/threadCacheRepository"
export type { CachedThreadEntry } from "./mail/threadCacheRepository"

export {
  countDrafts,
  createDraftId,
  deleteDraft,
  getDraft,
  listDrafts,
  saveDraft,
} from "./compose/draftRepository"
export type {
  DraftAttachmentRecord,
  StoredMailDraft,
} from "./compose/draftRepository"

export {
  listRecentContacts,
  recordSentRecipients,
  removeRecentContact,
  seedContactsFromMessages,
} from "./compose/contactRepository"
export type { RecentContact } from "./compose/contactRepository"

export { getAttachmentFilesDir, getDraftFilesDir } from "./storage/paths"

export {
  migrateLegacyScriptStorage,
  pruneLegacyStorage,
} from "./migration/legacyStorage"

export { PROVIDER_PRESETS, getPreset, guessProviderByEmail } from "./presets"

export type {
  AuthType,
  ConnectionProfile,
  EmailAccount,
  EmailProviderId,
  ListMessagesInput,
  ListMessagesResult,
  MailAction,
  MailAddress,
  MailAttachment,
  MailFolder,
  MailMessageDetail,
  MailMessageSummary,
  ProviderPreset,
  SendMailInput,
} from "./types"

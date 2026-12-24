import { Path } from "scripting"

const DATA_ROOT_FOLDER = "email-tools"
const DB_SUBDIR = "db"
const DRAFT_FILES_SUBDIR = "draft-files"
const ATTACHMENTS_SUBDIR = "attachments"
const DB_FILE_NAME = "mail_client.sqlite"

export function getDataRootDir(): string {
  return Path.join(FileManager.appGroupDocumentsDirectory, DATA_ROOT_FOLDER)
}

export function getDatabaseDir(): string {
  return Path.join(getDataRootDir(), DB_SUBDIR)
}

export function getDatabasePath(): string {
  return Path.join(getDatabaseDir(), DB_FILE_NAME)
}

export function getDraftFilesDir(): string {
  return Path.join(getDataRootDir(), DRAFT_FILES_SUBDIR)
}

export function getAttachmentFilesDir(): string {
  return Path.join(getDataRootDir(), ATTACHMENTS_SUBDIR)
}

export function ensureAppDirectories(): void {
  for (const dir of [
    getDataRootDir(),
    getDatabaseDir(),
    getDraftFilesDir(),
    getAttachmentFilesDir(),
  ]) {
    if (!FileManager.existsSync(dir)) {
      FileManager.createDirectorySync(dir, true)
    }
  }
}

export function toRelativeDataPath(absolutePath: string): string {
  const root = getDataRootDir()
  const prefix = root.endsWith("/") ? root : `${root}/`
  if (absolutePath.startsWith(prefix)) {
    return absolutePath.slice(prefix.length)
  }
  return absolutePath
}

export function resolveDataPath(storedPath: string): string {
  if (!storedPath) return ""
  if (storedPath.startsWith("/")) return storedPath
  return Path.join(getDataRootDir(), storedPath)
}

export function isManagedDraftFilePath(storedPath: string): boolean {
  if (!storedPath) return false
  if (!storedPath.startsWith("/")) {
    return storedPath.startsWith(`${DRAFT_FILES_SUBDIR}/`)
  }
  const managedPrefix = `${getDraftFilesDir()}/`
  return storedPath.startsWith(managedPrefix)
}

export function isManagedAttachmentFilePath(storedPath: string): boolean {
  if (!storedPath) return false
  if (!storedPath.startsWith("/")) {
    return storedPath.startsWith(`${ATTACHMENTS_SUBDIR}/`)
  }
  const managedPrefix = `${getAttachmentFilesDir()}/`
  return storedPath.startsWith(managedPrefix)
}

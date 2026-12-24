declare global {
  const Dialog: {
    alert(options: { message: string; title?: string; buttonLabel?: string }): Promise<void>
    confirm(options: {
      message: string
      title?: string
      cancelLabel?: string
      confirmLabel?: string
    }): Promise<boolean>
    prompt(options: {
      title: string
      message?: string
      defaultValue?: string
      obscureText?: boolean
      selectAll?: boolean
      placeholder?: string
      cancelLabel?: string
      confirmLabel?: string
      keyboardType?: unknown
    }): Promise<string | null>
    actionSheet(options: {
      title: string
      message?: string
      cancelButton?: boolean
      actions: Array<{ label: string; destructive?: boolean }>
    }): Promise<number | null>
  }

  namespace Storage {
    function set<T>(key: string, value: T, options?: { shared: boolean }): boolean
    function get<T>(key: string, options?: { shared: boolean }): T | null
    function remove(key: string, options?: { shared: boolean }): void
  }

  namespace Pasteboard {
    function setString(value: string | null): Promise<void>
  }

  namespace HapticFeedback {
    function lightImpact(): void
    function mediumImpact(): void
    function heavyImpact(): void
    function notificationSuccess(): void
    function notificationError(): void
    function notificationWarning(): void
  }

  namespace FileManager {
    function isFileStoredIniCloud(filePath: string): boolean
    function isiCloudFileDownloaded(filePath: string): boolean
    function downloadFileFromiCloud(filePath: string): Promise<boolean>
    function readAsData(path: string): Promise<Data>
    function readAsString(path: string, encoding?: unknown): Promise<string>
    function writeAsString(path: string, contents: string, encoding?: unknown): Promise<void>
    function mimeType(path: string): string
    function createDirectory(path: string, recursive?: boolean): Promise<void>
    function existsSync(path: string): boolean
    function remove(path: string): Promise<void>
  }

  namespace DocumentPicker {
    function pickFiles(options?: {
      initialDirectory?: string
      types?: unknown[]
      shouldShowFileExtensions?: boolean
      allowsMultipleSelection?: boolean
    }): Promise<string[]>
    function stopAcessingSecurityScopedResources(): void
  }

  type EditorControllerOptions = {
    content?: string
    ext?: "tsx" | "ts" | "js" | "jsx" | "txt" | "md" | "css" | "html" | "json"
    readOnly?: boolean
  }

  class EditorController {
    constructor(options?: EditorControllerOptions)
    content: string
    onContentChanged?: (content: string) => void
    dispose(): void
  }

  class WebViewController {
    constructor(options?: { ephemeral?: boolean })
    loadFile(path: string, allowingReadAccessTo?: string): Promise<boolean>
    loadHTML(html: string, baseURL?: string): Promise<boolean>
    evaluateJavaScript<T = unknown>(javascript: string): Promise<T>
    addScriptMessageHandler<P = unknown, R = unknown>(
      name: string,
      handler: (params?: P) => R,
    ): Promise<void>
    dispose(): void
  }

  function setTimeout(callback: () => void, timeout?: number): number
  function clearTimeout(timerId: number): void
}

export {}

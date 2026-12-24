import { Script } from "scripting"
import { RUNTIME_DIR_NAME } from "./config"

const dataDirectory = `${FileManager.appGroupDocumentsDirectory}/QQ音乐`

export const paths = {
  dataDirectory,
  appIcon: `${Script.directory}/assets/qqmusic.png`,
  changelog: `${Script.directory}/CHANGELOG.md`,
  sessionDirectory: `${dataDirectory}/session`,
  runtimeDirectory: `${dataDirectory}/runtime`,
  runtimeArchive: `${dataDirectory}/runtime/legacy`,
  legacyRuntimeDirectory: `${FileManager.appGroupDocumentsDirectory}/${RUNTIME_DIR_NAME}`,
  runtimeMigrationMarker: `${dataDirectory}/runtime-layout-v1.json`,
  asset: (name: string) => `${Script.directory}/core/${name}`,
}

export function ensureDataDirectory(): void {
  if (!FileManager.existsSync(paths.dataDirectory)) {
    FileManager.createDirectorySync(paths.dataDirectory, true)
  }
}

import { Button, HStack, Image, ScrollView, Text, useMemo } from "scripting"
import { compareFolderRole, formatFolderName, resolveFolderRole } from "../../common"
import type { MailFolderRole } from "../../common"
import type { MailFolder } from "../../core"
import { DEFAULT_FOLDER } from "./mailListState"

type MailFolderPickerProps = {
  folders: MailFolder[]
  currentFolder: string
  onSelect: (folder: string) => void
}

type FolderOption = {
  name: string
  label: string
  role: MailFolderRole
}

const ROLE_ICON: Record<MailFolderRole, string> = {
  inbox: "tray.fill",
  starred: "star.fill",
  important: "bookmark.fill",
  drafts: "doc.text",
  sent: "paperplane.fill",
  archive: "archivebox.fill",
  all: "tray.2.fill",
  junk: "exclamationmark.octagon.fill",
  trash: "trash.fill",
  custom: "folder.fill",
}

function buildOptions(folders: MailFolder[]): FolderOption[] {
  if (folders.length === 0) {
    return [{ name: DEFAULT_FOLDER, label: "收件箱", role: "inbox" }]
  }
  return folders
    .map(folder => ({
      name: folder.name,
      label: formatFolderName(folder.name),
      role: resolveFolderRole(folder.name, folder.flags),
    }))
    .sort((left, right) => {
      const byRole = compareFolderRole(left.role, right.role)
      if (byRole !== 0) return byRole
      return left.label.localeCompare(right.label)
    })
}

export function MailFolderPicker({
  folders,
  currentFolder,
  onSelect,
}: MailFolderPickerProps) {
  const options = useMemo(() => buildOptions(folders), [folders])

  return (
    <ScrollView
      axes="horizontal"
      scrollIndicator="hidden"
    >
      <HStack
        spacing={8}
        padding={{ leading: 0, trailing: 2, top: 0, bottom: 0 }}
        buttonStyle="borderless"
      >
        {options.map(option => {
          const active = option.name === currentFolder
          return (
            <Button
              key={option.name}
              action={() => {
                if (!active) onSelect(option.name)
              }}
            >
              <HStack
                spacing={6}
                alignment="center"
                padding={{ horizontal: 12, vertical: 7 }}
                background={{
                  style: active
                    ? "systemBlue"
                    : "secondarySystemGroupedBackground",
                  shape: { type: "capsule", style: "continuous" },
                }}
              >
                <Image
                  systemName={ROLE_ICON[option.role]}
                  font={12}
                  foregroundStyle={active ? "white" : "secondaryLabel"}
                />
                <Text
                  font={13}
                  fontWeight={active ? "semibold" : "medium"}
                  foregroundStyle={active ? "white" : "label"}
                  lineLimit={1}
                  fixedSize={{ horizontal: true, vertical: false }}
                >
                  {option.label}
                </Text>
              </HStack>
            </Button>
          )
        })}
      </HStack>
    </ScrollView>
  )
}

import {
  Button,
  Color,
  HStack,
  Image,
  NavigationLink,
  Spacer,
  Text,
  VStack,
  ZStack,
  useColorScheme,
} from "scripting"
import { log } from "../../../../core/logging/logger"
import { SearchPlaylist } from "../../../../domain/music/models"
import { ACCENT, withAlpha } from "../../../theme/theme"

export function QuickCategoryCard({
  title,
  icon,
  tint,
  count,
  suffix,
  destination,
}: {
  title: string
  icon: string
  tint: Color
  count?: number

  suffix?: string
  destination: JSX.Element
}) {
  const scheme = useColorScheme()
  const dark = scheme === "dark"
  return (
    <NavigationLink destination={destination}>
      <HStack
        spacing={12}
        padding={14}
        background={dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.03)"}
        clipShape={{ type: "rect", cornerRadius: 12 }}
        frame={{ maxWidth: "infinity" }}
      >
        <VStack
          frame={{ width: 44, height: 44, alignment: "center" }}
          background={withAlpha(tint, dark ? 0.18 : 0.12)}
          clipShape={{ type: "rect", cornerRadius: 12 }}
        >
          <Image systemName={icon} font={20} foregroundStyle={tint} />
        </VStack>
        <VStack alignment="leading" spacing={2}>
          <Text font="headline" fontWeight="semibold" foregroundStyle="label">{title}</Text>
          {count !== undefined ? (
            <Text font="caption" foregroundStyle="secondaryLabel">
              {count} 首歌曲{suffix ? ` · ${suffix}` : ""}
            </Text>
          ) : null}
        </VStack>
        <Spacer />
      </HStack>
    </NavigationLink>
  )
}

export function ErrorRetryView({ onRetry }: { onRetry: () => void }) {
  return (
    <VStack
      padding={32}
      alignment="center"
      spacing={12}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <Image systemName="exclamationmark.icloud" font={40} foregroundStyle="secondaryLabel" />
      <Text foregroundStyle="secondaryLabel">加载失败，请检查网络</Text>
      <Button buttonStyle="bordered" tint={ACCENT} action={onRetry}>
        <Text font="subheadline" fontWeight="medium" foregroundStyle={ACCENT}>重试</Text>
      </Button>
    </VStack>
  )
}

export function PlaylistRow({
  name,
  count,
  icon,
  tint,
  showTrash,
  onDelete,
  destination,
  cover,
}: {
  name: string
  count: number
  icon: string
  tint: string
  showTrash?: boolean
  onDelete?: () => void
  destination: JSX.Element

  cover?: string
}) {
  const scheme = useColorScheme()
  const dark = scheme === "dark"
  void tint
  return (
    <NavigationLink destination={destination}>
      <ZStack alignment="leading">
        <HStack
          spacing={12}
          padding={{ vertical: 10, horizontal: 16 }}
          frame={{ maxWidth: "infinity" }}
        >
        {cover ? (
          <Image
            filePath={cover}
            resizable={true}
            scaleToFill={true}
            frame={{ width: 44, height: 44 }}
            clipShape={{ type: "rect", cornerRadius: 8 }}
          />
        ) : (
          <VStack
            frame={{ width: 44, height: 44, alignment: "center" }}
            background={dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)"}
            clipShape={{ type: "rect", cornerRadius: 8 }}
          >
            <Image systemName={icon} font={18} foregroundStyle="secondaryLabel" />
          </VStack>
        )}
        <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <Text font="headline" lineLimit={1}>{name}</Text>
          <Text font="caption" foregroundStyle="secondaryLabel">{count} 首歌曲</Text>
        </VStack>
        {showTrash ? <Spacer /> : null}
        </HStack>
        {showTrash ? (
          <HStack
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            contentShape="rect"
          >
            <Spacer />
            <Button buttonStyle="borderless" action={onDelete ?? (() => {})}>
              <Image systemName="trash" font={14} foregroundStyle="red" padding={{ horizontal: 8 }} />
            </Button>
          </HStack>
        ) : null}
      </ZStack>
    </NavigationLink>
  )
}

export function FavoritePlaylistRow({
  playlist,
  onToggle,
}: {
  playlist: SearchPlaylist
  onToggle: () => void
}) {
  return (
    <HStack
      spacing={12}
      padding={{ vertical: 10, horizontal: 16 }}
      frame={{ maxWidth: "infinity" }}
    >
      {playlist.img ? (
        <Image
          imageUrl={playlist.img}
          resizable={true}
          scaleToFill={true}
          frame={{ width: 52, height: 52 }}
          clipShape={{ type: "rect", cornerRadius: 6 }}
          onError={(err) => log.warn("library", "收藏歌单封面加载失败:", playlist.name, "img=", playlist.img, "err=", err)}
          placeholder={
            <VStack
              frame={{ width: 52, height: 52 }}
              background="tertiarySystemFill"
              clipShape={{ type: "rect", cornerRadius: 6 }}
              alignment="center"
            >
              <Image systemName="music.note.list" font={20} foregroundStyle="secondaryLabel" />
            </VStack>
          }
        />
      ) : (
        <VStack
          frame={{ width: 52, height: 52 }}
          background="tertiarySystemFill"
          clipShape={{ type: "rect", cornerRadius: 6 }}
          alignment="center"
        >
          <Image systemName="music.note.list" font={20} foregroundStyle="secondaryLabel" />
        </VStack>
      )}
      <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font="headline" lineLimit={1}>{playlist.name}</Text>
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
          {playlist.songCount} 首{playlist.nickname ? ` · 创建者 ${playlist.nickname}` : ""}
        </Text>
      </VStack>
      <Spacer />
      <Image systemName="heart.fill" font={16} foregroundStyle="#ff3b30" padding={{ horizontal: 8 }} />
    </HStack>
  )
}

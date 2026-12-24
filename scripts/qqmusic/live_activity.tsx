import {
  HStack,
  Image,
  LiveActivity,
  LiveActivityUI,
  LiveActivityUIExpandedCenter,
  Text,
  type LiveActivityUIBuilder,
} from "scripting"

export type LoginActivityState = {

  text: string

  seconds: number
}

function ContentView({ text, seconds }: LoginActivityState) {
  return (
    <HStack spacing={8} activityBackgroundTint={{ light: "systemBackground", dark: "systemBackground" }}>
      <Image systemName="qrcode" foregroundStyle="systemGreen" />
      <Text font="caption" bold lineLimit={1}>
        {text}
      </Text>
      <Text font="caption2" foregroundStyle="secondaryLabel">
        {seconds}s
      </Text>
    </HStack>
  )
}

const builder: LiveActivityUIBuilder<LoginActivityState> = state => (
  <LiveActivityUI
    content={<ContentView {...state} />}
    compactLeading={<Image systemName="qrcode" foregroundStyle="systemGreen" />}
    compactTrailing={
      <Text font="caption2" foregroundStyle="systemGreen">
        {state.seconds}s
      </Text>
    }
    minimal={<Image systemName="qrcode" foregroundStyle="systemGreen" />}
  >
    <LiveActivityUIExpandedCenter>
      <ContentView {...state} />
    </LiveActivityUIExpandedCenter>
  </LiveActivityUI>
)

export const LoginLiveActivity = LiveActivity.register<LoginActivityState>(
  "QQMusicLogin",
  builder,
)

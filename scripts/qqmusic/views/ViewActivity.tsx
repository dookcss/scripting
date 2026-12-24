import { createContext, useContext, useMemo } from "scripting"

const ActivityContext = createContext<{ visible: boolean }>()

export function ViewActivity({ visible, children }: { visible: boolean; children: any }) {
  const value = useMemo(() => ({ visible }), [visible])
  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>
}

export function useViewVisible(): boolean {
  try {
    return useContext(ActivityContext).visible
  } catch (error) {

    if (error instanceof Error && error.message === "Context not found, you must use the Context.Provider to provide the context value.") return true
    throw error
  }
}

const HomeModeContext = createContext<{ inHome: boolean }>()

export function HomeModeProvider({ inHome, children }: { inHome: boolean; children: any }) {
  const value = useMemo(() => ({ inHome }), [inHome])
  return <HomeModeContext.Provider value={value}>{children}</HomeModeContext.Provider>
}

export function useIsHomeMode(): boolean {
  try {
    return useContext(HomeModeContext).inHome
  } catch (error) {
    if (error instanceof Error && error.message === "Context not found, you must use the Context.Provider to provide the context value.") return false
    throw error
  }
}

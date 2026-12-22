import { useInsertionEffect } from 'react'
import { Outlet } from 'react-router'
import { FailureServer } from '@agenthix/ui/attention'
import '@fontsource-variable/inter'
import './Main.css'
import { VoiceCallProvider } from './shared/providers/VoiceCallProvider'
import { NavDrawerProvider } from './shared/context/NavDrawerContext'
import { ActiveNavProvider } from './shared/context/ActiveNavContext'
import { RootShell } from './shared/layouts/RootShell'
import { useReturnAfterSignIn } from './shared/hooks/useReturnAfterSignIn'
import { useSyncBrowserTimezone } from './shared/hooks/useSyncBrowserTimezone'
import { showStoredTheme } from './shared/theme'

export function App() {
  // Before the first painted frame, and before any screen's own effects read a colour.
  useInsertionEffect(showStoredTheme, [])
  useReturnAfterSignIn()
  useSyncBrowserTimezone()
  return (
    <FailureServer name="HQ">
      <VoiceCallProvider>
        <NavDrawerProvider>
          <ActiveNavProvider>
            <RootShell dataRouter>
              <Outlet />
            </RootShell>
          </ActiveNavProvider>
        </NavDrawerProvider>
      </VoiceCallProvider>
    </FailureServer>
  )
}

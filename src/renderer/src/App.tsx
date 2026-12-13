import { useEffect } from 'react'
import { Sidebar } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { Dashboard } from './features/dashboard/Dashboard'
import { LearnPage } from './features/learn/LearnPage'
import { NetworkingPlayground } from './features/networking/NetworkingPlayground'
import { SerializationLab } from './features/serialization/SerializationLab'
import { SocketLab } from './features/sockets/SocketLab'
import { SystemsExplorer } from './features/systems/SystemsExplorer'
import { ModulePlaceholder } from './features/placeholder/ModulePlaceholder'
import { MODULES } from './lib/modules'
import { useAppStore } from './stores/app-store'

export default function App() {
  const route = useAppStore((s) => s.route)

  useEffect(() => {
    let cancelled = false
    let off: (() => void) | undefined
    void useAppStore
      .getState()
      .init()
      .then((unsubscribe) => {
        if (cancelled) unsubscribe()
        else off = unsubscribe
      })
    return () => {
      cancelled = true
      off?.()
    }
  }, [])

  const module = MODULES.find((m) => m.id === route)

  return (
    <div className="flex h-full flex-col">
      <TitleBar platform={window.synclab.platform} />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 overflow-y-auto" id="main">
          {route === 'dashboard' && <Dashboard />}
          {route === 'learn' && <LearnPage />}
          {route === 'systems' && <SystemsExplorer />}
          {route === 'serialization' && <SerializationLab />}
          {route === 'networking' && <NetworkingPlayground />}
          {route === 'sockets' && <SocketLab />}
          {route !== 'dashboard' && route !== 'learn' && route !== 'systems' && route !== 'serialization' && route !== 'networking' && route !== 'sockets' && module && (
            <ModulePlaceholder module={module} />
          )}
        </main>
      </div>
    </div>
  )
}

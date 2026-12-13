export function TitleBar({ platform }: { platform: string }) {
  const isMac = platform === 'darwin'
  return (
    <div
      className={`drag flex h-10 shrink-0 items-center border-b border-line bg-panel ${
        isMac ? 'pl-20' : 'pl-4 pr-36'
      }`}
    >
      <span className="text-[13px] font-medium tracking-tight text-fg">SyncLab</span>
      <span className="ml-2 text-xs text-fg-subtle">systems engineering laboratory</span>
    </div>
  )
}

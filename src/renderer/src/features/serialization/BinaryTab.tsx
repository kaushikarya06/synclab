import { useMemo, useState } from 'react'
import { decodeBinary, encodeBinary, equivalentJson, KINDS, type BinaryMessage, type Endian, type Kind } from '@shared/serialization/binary'
import { utf8Encode } from '@shared/serialization/utf8'
import { ByteGrid, type Segment } from '../../components/ui/ByteGrid'
import { Card } from '../../components/ui/Card'
import { ErrorLine, Explain, inputClass, Label, Pill, Stat } from '../../components/ui/FormParts'

export function BinaryTab() {
  const [msg, setMsg] = useState<BinaryMessage>({ kind: 'chat', id: 258, ackRequested: true, urgent: false, text: 'héllo' })
  const [endian, setEndian] = useState<Endian>('big')
  const [readEndian, setReadEndian] = useState<Endian>('big')
  const [flips, setFlips] = useState<number[]>([])

  const encoded = useMemo(() => {
    try {
      return { ok: true as const, ...encodeBinary(msg, endian) }
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) }
    }
  }, [msg, endian])

  const damaged = useMemo(() => {
    if (!encoded.ok) return null
    const copy = encoded.bytes.slice()
    for (const i of flips) if (i < copy.length) copy[i] = copy[i]! ^ 0xff
    return copy
  }, [encoded, flips])

  let decoded: BinaryMessage | null = null
  let decodeError: string | null = null
  if (damaged) {
    try {
      decoded = decodeBinary(damaged, readEndian)
    } catch (err) {
      decodeError = err instanceof Error ? err.message : String(err)
    }
  }

  const segments: Segment[] = encoded.ok ? encoded.fields.map((f, i) => ({ start: f.offset, length: f.length, label: f.name, tone: i % 5 })) : []
  const jsonBytes = utf8Encode(equivalentJson(msg)).length

  const set = (patch: Partial<BinaryMessage>) => {
    setMsg({ ...msg, ...patch })
    setFlips([])
  }

  return (
    <div className="space-y-4">
      <Card title="1. Design a message" subtitle="A binary format is an agreement: field 1 is here, field 2 is there, this many bytes each.">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="bin-kind">Kind</Label>
            <select id="bin-kind" data-testid="bin-kind" value={msg.kind} onChange={(e) => set({ kind: e.target.value as Kind })} className={inputClass}>
              {Object.keys(KINDS).map((k) => (
                <option key={k} value={k}>
                  {k} ({KINDS[k as Kind]})
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="bin-id">Id (0 to 4294967295)</Label>
            <input
              id="bin-id"
              data-testid="bin-id"
              type="number"
              value={msg.id}
              onChange={(e) => set({ id: Number(e.target.value) })}
              className={inputClass}
            />
          </div>
        </div>
        <div className="mt-3">
          <Label htmlFor="bin-text">Text</Label>
          <input id="bin-text" data-testid="bin-text" value={msg.text} onChange={(e) => set({ text: e.target.value })} className={inputClass} spellCheck={false} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Pill active={msg.ackRequested} onClick={() => set({ ackRequested: !msg.ackRequested })}>
            flag: ack requested
          </Pill>
          <Pill active={msg.urgent} onClick={() => set({ urgent: !msg.urgent })}>
            flag: urgent
          </Pill>
          <span className="mx-1 w-px bg-line" aria-hidden />
          <Pill
            active={endian === 'big'}
            onClick={() => {
              setEndian('big')
              setReadEndian('big')
              setFlips([])
            }}
            testId="endian-big"
          >
            big-endian
          </Pill>
          <Pill
            active={endian === 'little'}
            onClick={() => {
              setEndian('little')
              setReadEndian('little')
              setFlips([])
            }}
            testId="endian-little"
          >
            little-endian
          </Pill>
        </div>
      </Card>

      <Card title="2. The bytes" subtitle="Each colour is one field of the format.">
        {encoded.ok ? (
          <div className="space-y-3">
            <ByteGrid bytes={encoded.bytes} segments={segments} ariaLabel="Encoded binary message" testId="bin-grid" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase tracking-wide text-fg-subtle">
                    <th className="py-1.5 pr-3 font-medium">Field</th>
                    <th className="py-1.5 pr-3 font-medium">Bytes</th>
                    <th className="py-1.5 font-medium">Meaning</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {encoded.fields.map((f) => (
                    <tr key={f.name}>
                      <td className="py-1 pr-3 text-fg">{f.name}</td>
                      <td className="py-1 pr-3 font-mono text-fg-muted">
                        {f.offset}
                        {f.length > 1 ? `-${f.offset + f.length - 1}` : ''}
                      </td>
                      <td className="py-1 text-fg-muted">{f.meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Binary" value={`${encoded.bytes.length} bytes`} testId="bin-size" />
              <Stat label="Same data as JSON" value={`${jsonBytes} bytes`} testId="bin-json-size" />
              <Stat label="Saving" value={`${Math.round((1 - encoded.bytes.length / jsonBytes) * 100)} %`} hint="the price: you need the spec to read it" />
            </div>
          </div>
        ) : (
          <ErrorLine testId="bin-encode-error">{encoded.error}</ErrorLine>
        )}
      </Card>

      {encoded.ok && damaged && (
        <Card title="3. Receiving it" subtitle="Experiment: flip a byte, or read with the wrong byte order.">
          <div className="mb-3 flex flex-wrap gap-2">
            {encoded.fields.map((f) => (
              <Pill
                key={f.name}
                active={flips.includes(f.offset)}
                onClick={() => setFlips(flips.includes(f.offset) ? flips.filter((x) => x !== f.offset) : [...flips, f.offset])}
                testId={`flip-${f.name.replace(' ', '-')}`}
              >
                corrupt {f.name}
              </Pill>
            ))}
            <span className="mx-1 w-px bg-line" aria-hidden />
            <Pill active={readEndian !== endian} onClick={() => setReadEndian(readEndian === 'big' ? 'little' : 'big')} testId="wrong-endian">
              read as {readEndian === 'big' ? 'little' : 'big'}-endian
            </Pill>
          </div>
          <ByteGrid bytes={damaged} segments={segments} ariaLabel="Received bytes" />
          <div className="mt-3">
            {decodeError ? (
              <ErrorLine testId="bin-decode-error">{decodeError}</ErrorLine>
            ) : (
              <pre className="rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[12.5px] text-fg" data-testid="bin-decoded">
                {JSON.stringify(decoded, null, 2)}
              </pre>
            )}
          </div>
          <div className="mt-2">
            <Explain>
              Reading with the wrong byte order does not raise an error: the id silently becomes a different number. Format
              mistakes are often silent, so real protocols add a version byte and checks like the ones above.
            </Explain>
          </div>
        </Card>
      )}
    </div>
  )
}

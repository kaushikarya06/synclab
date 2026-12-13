import { useMemo, useState } from 'react'
import { base64Groups, base64Overhead, EncodingError, fromBase64, toBase64, toHex } from '@shared/serialization/encodings'
import { utf8Decode, utf8Encode, Utf8DecodeError } from '@shared/serialization/utf8'
import { ByteGrid } from '../../components/ui/ByteGrid'
import { Card } from '../../components/ui/Card'
import { ErrorLine, Explain, inputClass, Label, Stat } from '../../components/ui/FormParts'

function Out({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div>
      <Label>{label}</Label>
      <p className="break-all rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[12.5px] text-fg" data-testid={testId}>
        {value || '(empty)'}
      </p>
    </div>
  )
}

export function Base64Tab() {
  const [text, setText] = useState('Hello, SyncLab!')
  const [incoming, setIncoming] = useState('SGVsbG8sIFN5bmNMYWIh')

  const bytes = useMemo(() => utf8Encode(text), [text])
  const std = toBase64(bytes)
  const url = toBase64(bytes, { url: true })
  const overhead = base64Overhead(bytes.length)
  const groups = useMemo(() => base64Groups(bytes, 2), [bytes])

  let decodedBytes: Uint8Array | null = null
  let decodedText: string | null = null
  let decodeError: string | null = null
  try {
    decodedBytes = fromBase64(incoming)
    try {
      decodedText = utf8Decode(decodedBytes, true)
    } catch (err) {
      // Not text: these bytes are binary data. That is a normal outcome, not an error.
      if (!(err instanceof Utf8DecodeError)) throw err
    }
  } catch (err) {
    decodeError = err instanceof EncodingError ? err.message : String(err)
  }

  return (
    <div className="space-y-4">
      <Card title="1. Writing bytes with safe characters" subtitle="Bytes can be any number 0-255, which cannot be pasted into JSON, a URL or an email. Base64 and hex can.">
        <Label htmlFor="b64-input">Text (converted to UTF-8 bytes first)</Label>
        <textarea
          id="b64-input"
          data-testid="b64-input"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`${inputClass} resize-y`}
          spellCheck={false}
        />
        <div className="mt-3 space-y-3">
          <ByteGrid bytes={bytes} ariaLabel="Bytes" />
          <Out label="Hexadecimal (2 characters per byte)" value={toHex(bytes, '')} testId="hex-out" />
          <Out label="Base64 (4 characters per 3 bytes)" value={std} testId="b64-out" />
          <Out label="Base64url (safe inside web addresses, no padding)" value={url} testId="b64url-out" />
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Bytes" value={String(bytes.length)} />
            <Stat label="Base64 characters" value={String(overhead.chars)} />
            <Stat label="Growth" value={`${Math.round((overhead.ratio - 1) * 100)} %`} hint="always about one third" />
          </div>
        </div>
      </Card>

      <Card title="2. How Base64 works" subtitle="Three bytes are 24 bits. Cut those 24 bits into four pieces of 6 bits, and write each piece as one of 64 characters.">
        {groups.length === 0 ? (
          <p className="text-sm text-fg-muted">Type some text above.</p>
        ) : (
          <div className="space-y-4" data-testid="b64-groups">
            {groups.map((g, i) => (
              <div key={i} className="rounded-md border border-line bg-canvas p-3 font-mono text-[12.5px]">
                <div className="text-fg-subtle">group {i + 1}: bytes {g.bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')}</div>
                <div className="mt-1 text-fg">{g.bits}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {g.sextets.map((s, j) => (
                    <span key={j} className="rounded-sm bg-accent/10 px-2 py-1 text-accent">
                      {s.bits} = {s.value} &rarr; <b className="text-fg">{s.char}</b>
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <Explain>
              Only 64 characters are needed because each carries 6 bits. When the byte count is not a multiple of 3, "=" padding fills
              the last group. Base64 is <b className="text-fg">not encryption</b>: anyone can decode it. It is only a way to write bytes as text.
            </Explain>
          </div>
        )}
      </Card>

      <Card title="3. Decoding" subtitle="Paste Base64 text and see the bytes it carries. Try a typo: the decoder reports exactly what is wrong.">
        <Label htmlFor="b64-incoming">Base64 text</Label>
        <textarea
          id="b64-incoming"
          data-testid="b64-incoming"
          rows={2}
          value={incoming}
          onChange={(e) => setIncoming(e.target.value)}
          className={`${inputClass} resize-y`}
          spellCheck={false}
        />
        <div className="mt-3 space-y-2">
          {decodeError ? (
            <ErrorLine testId="b64-error">{decodeError}</ErrorLine>
          ) : decodedBytes ? (
            <>
              <ByteGrid bytes={decodedBytes} ariaLabel="Decoded bytes" />
              <p className="rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[13px] text-fg" data-testid="b64-decoded">
                {decodedText ?? '(these bytes are not valid UTF-8 text: they are binary data)'}
              </p>
            </>
          ) : null}
        </div>
      </Card>
    </div>
  )
}

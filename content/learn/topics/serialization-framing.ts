import type { Topic } from '../../types'

export const serializationFraming: Topic = {
  id: 'serialization-framing',
  title: 'Serialization: from objects to bytes, and where messages begin and end',
  milestone: 'M2',
  summary:
    'A network carries only bytes. Learn how text becomes bytes (UTF-8), how bytes become safe text (Base64), what JSON loses, how to design a binary format, why messages need framing, and why every incoming message must be validated.',

  explanation: [
    'A network cable, a pipe between two processes and a file on disk all carry the same thing: bytes, which are numbers from 0 to 255. They do not carry strings, objects, dates or emoji. Serialization is the agreement that turns a value in your program into bytes on one side and back into a value on the other side. If the two sides disagree about the agreement, the result is garbage or an error.',
    'Text is the first example. UTF-8 is the agreement for turning characters into bytes. The letter "h" is one byte (68 in hexadecimal). The letter "é" is two bytes (c3 a9). Most Chinese characters are three bytes and emoji are four. So "héllo" has 5 characters but 6 bytes, and JavaScript\'s .length says something else again (it counts UTF-16 units, which are different from both). Message limits, buffers and length fields are always about bytes.',
    'Bytes are awkward to write down, so they are often shown as hexadecimal (two characters per byte) or Base64 (four characters for every three bytes, using only letters, digits, + and /). Base64 exists so that arbitrary bytes can travel through places that only accept text, such as JSON, email or a web address. It is not encryption: anyone can decode it.',
    'JSON is the most common text format for structured data, and it is a deliberate subset of what JavaScript can hold. undefined, NaN, Date, Map, Set, BigInt and functions either disappear, change, or throw. Integers beyond 2^53 lose precision before JSON is even involved. The lab runs the real JSON.stringify and JSON.parse so you can see each case.',
    'When size and speed matter, programs design a binary format: a fixed layout such as "1 byte version, 1 byte kind, 4 bytes id, ...". Multi-byte numbers need an agreed byte order, called endianness. Network protocols use big-endian (most significant byte first). Reading with the wrong order does not fail: it silently gives you a different number.',
    'Finally, a stream such as TCP has no message boundaries. If you send "hello" and then "world", the receiver may get "helloworld" in one piece, or "hel" and "loworld", or any other cut. Framing puts the boundaries back: either a length in front of each message, or a delimiter such as a newline after it. The receiver must buffer bytes until a whole message has arrived, and must never assume that one chunk equals one message.',
    'Anything that arrives from outside is untrusted. Validation checks it in layers, cheapest first: size, then encoding, then syntax, then nesting depth, then the schema (the exact fields and types expected). Rejecting early is both safer and cheaper.'
  ],

  why: [
    'Two programs can only cooperate if they agree on what the bytes mean. Standards such as UTF-8, Base64 and JSON exist so that programs written by different people in different languages can exchange data without a private agreement.',
    'The byte-versus-character distinction is a classic source of real bugs: a "50 character" limit that is really 50 bytes truncates names in the middle of a letter; a database column that is "255 bytes" holds fewer characters than expected for non-English text.',
    'Framing exists because TCP was designed to be a reliable stream, not a message service. Chunk boundaries depend on timing, buffer sizes and network conditions, so code that works on your laptop, where each send usually arrives whole, breaks on a real network.',
    'Validation exists because the sender may be buggy, outdated or hostile. A length field that says "4 gigabytes follow" must be refused before memory is allocated for it. A deeply nested value can exhaust a parser. An unknown extra field may be an attempt to smuggle something past a check.'
  ],

  examples: [
    'HTTP/1.1 frames a message body with a Content-Length header (a length prefix) or with chunked encoding (length-prefixed chunks).',
    'Redis, SMTP and many chat protocols are line based: each message ends with a newline (or carriage return and newline), which is delimiter framing.',
    'WebSocket frames every message with a small binary header that includes its length. You will see it in M4.',
    'Email attachments and data: URLs use Base64 so that binary files can pass through text-only systems. JSON Web Tokens use the URL-safe variant, Base64url.',
    'Yjs, the CRDT library used in M6, sends updates as compact binary data rather than JSON, for size and speed.'
  ],

  diagram: {
    title: 'From a value to bytes on the wire, and back',
    art: [
      '  sender                                                    receiver',
      '  ------                                                    --------',
      '  value  {type:"chat", id:7, text:"héllo"}                  value (validated)',
      '    |                                                            ^',
      '    | JSON.stringify                                  schema check (zod)',
      '    v                                                            |',
      '  text   {"type":"chat","id":7,"text":"héllo"}              depth check',
      '    |                                                            |',
      '    | UTF-8 encode  (é = c3 a9)                          JSON.parse (syntax)',
      '    v                                                            |',
      '  bytes  7b 22 74 ... 68 c3 a9 6c 6c 6f ...                 UTF-8 decode (strict)',
      '    |                                                            |',
      '    | frame: 00 00 00 2a  + bytes     (length prefix)      size check',
      '    v                                                            |',
      '  stream ===== chunk ===== chunk ===== chunk =====> buffer until a whole frame',
      '         (cut anywhere by the network: the receiver must cope)'
    ].join('\n'),
    caption:
      'Each step on the left has an exact mirror on the right. The Serialization Lab lets you run every one of them and break them on purpose.'
  },

  experiment: [
    'Open Serialization Lab from the sidebar. On "Text & UTF-8", keep the default text. Compare the three numbers: characters, JavaScript length, bytes on the wire. They differ because of the emoji and the accented letter.',
    'Click the "Emoji" preset and read the table: one emoji is one character, two JavaScript units, four bytes. Then click "Lose the last byte" with strict decoding on, and read the error. Turn strict decoding off and see the quiet replacement character instead.',
    'Open "Base64 & hex". Type "Man". In "How Base64 works" you should see the bits 01001101 01100001 01101110 regrouped as 010011 010110 000101 101110, which become T, W, F, u. Then type "hello" and check the result against the command below.',
    'In the decoder box, delete one character from the Base64 text. The decoder reports the exact problem rather than guessing.',
    'Open "JSON". Click each row of the gallery: undefined, NaN, Date, BigInt, Map. For each, predict first whether the data survives, then read the verdict. Edit the JSON editor to add a trailing comma and read the error.',
    'Open "Binary format". Keep the defaults and look at the coloured bytes. Switch between big-endian and little-endian: only the id and length fields change. Click "read as little-endian" while the format is big-endian: the id changes silently. Then click "corrupt version" and read the error.',
    'Open "Framing". Use the default messages with "length prefix" and chunk size 5. Read the table: some chunks complete no message, some complete one. Now try chunk size 1, then 64, then "random cuts" several times. The streaming decoder always finds the same three messages. The naive receiver in the last card does not.',
    'Still in "Framing", switch to "newline delimiter" and type a message containing two lines. The first line becomes two messages, because the newline is the boundary. This is why delimiter framing cannot carry arbitrary text.',
    'Open "Validation". Click each preset in turn and watch which stage fails first: truncated JSON fails at syntax, the deep nesting at depth, "Wrong types" at schema with the path of every bad field, "Too big" at size before anything is parsed.'
  ],

  commands: [
    {
      os: 'windows',
      command: "[BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes('héllo'))",
      note: 'Print the UTF-8 bytes of a string in hexadecimal. Read-only.'
    },
    {
      os: 'macos',
      command: "printf 'héllo' | xxd",
      note: 'Print the UTF-8 bytes of a string in hexadecimal, with the text alongside. Read-only.'
    },
    {
      os: 'windows',
      command: "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('hello'))",
      note: 'Encode the bytes of a string as Base64.'
    },
    {
      os: 'macos',
      command: "printf 'hello' | base64",
      note: 'Encode as Base64. Use printf, not echo, because echo adds a newline byte that changes the result.'
    },
    {
      os: 'both',
      command: "node -e \"console.log(JSON.stringify({ a: undefined, b: NaN, c: new Map([[1, 2]]) }))\"",
      note: 'See what JSON drops or changes, using the same Node.js that powers SyncLab. On Windows PowerShell, if the quotes cause trouble, run it from the lab\'s JSON tab instead.'
    }
  ],

  expectedOutput: [
    'Windows:  68-C3-A9-6C-6C-6F',
    'macOS:    00000000: 68c3 a96c 6c6f                      h..llo',
    '',
    'Base64 of "hello":  aGVsbG8=',
    '',
    'JSON of { a: undefined, b: NaN, c: Map }:  {"b":null,"c":{}}',
    '',
    'Framing "hello" + "héllo" with a 4-byte length prefix, in 5-byte chunks:',
    '  chunk 1: 00 00 00 05 68            -> no message yet, 5 bytes waiting',
    '  chunk 2: 65 6c 6c 6f 00            -> "hello" complete, 1 byte waiting',
    '  chunk 3: 00 00 06 68 c3            -> no message yet, 6 bytes waiting',
    '  chunk 4: a9 6c 6c 6f               -> "héllo" complete, 0 bytes waiting'
  ].join('\n'),

  outputExplained: [
    '68-C3-A9-6C-6C-6F is "héllo". The first byte, 68, is "h"; the pair C3 A9 is the single letter é; then 6C 6C 6F is "llo". Six bytes for five characters.',
    'aGVsbG8= is the five bytes of "hello" regrouped into 6-bit pieces and written with 8 characters. The "=" at the end is padding because five is not a multiple of three.',
    'The JSON line shows the silent losses: the property a (undefined) vanished, NaN became null, and the Map became an empty object. No error was raised for any of them.',
    'In the framing trace, notice that chunk boundaries fall in the middle of the length field and in the middle of the letter é. The decoder keeps the unfinished bytes (the "waiting" count includes the 4 length bytes) and only reports a message when it has a whole one. The chunking is simulated by the lab, to show what a real network is allowed to do.'
  ],

  mistakes: [
    'Counting characters when the limit is in bytes. Use the byte length of the encoded text for every size limit and length field.',
    'Assuming one network chunk is one message. It works on a fast local test and fails in production. Always buffer and frame.',
    'Using the newline delimiter for data that may contain newlines. Either escape them (JSON does) or use a length prefix.',
    'Trusting a length field. A hostile or corrupt length can ask you to wait for, or allocate, gigabytes. Set a maximum and refuse before buffering.',
    'Calling Base64 "encryption". It hides nothing. It only changes the alphabet.',
    'Forgetting the byte order. A number written big-endian and read little-endian does not raise an error, it just becomes a different number.',
    'Decoding leniently and moving on. Replacement characters (�) hide damaged data. Decode strictly when correctness matters.',
    'Sending large integer ids as JSON numbers. Anything above 2^53 loses precision; send it as a string.',
    'Parsing first and checking later. Check the size before parsing and the shape before using.'
  ],

  challenge:
    'Design a new message kind for the binary format on paper: "cursor", carrying an id (4 bytes) and two 16-bit numbers x and y. Write down the offset and length of every field, then predict the total size and the bytes for id 1, x 258 and y 3 in big-endian. Check your arithmetic against the Binary tab by using the closest existing kind, and explain how the receiver would know it is looking at a cursor message and not a chat message. Bonus: with length-prefix framing, what is the largest message a 4-byte prefix can announce, and why should a receiver refuse most of that range?',

  quiz: [
    {
      question: 'The text "héllo" has 5 characters. How many bytes does it take in UTF-8?',
      options: ['5', '6', '10', 'It depends on the computer'],
      answer: 1,
      explanation: 'Only é needs two bytes (c3 a9); h, l, l and o need one each. UTF-8 gives the same bytes on every computer, which is the point of a standard.'
    },
    {
      question: 'Why does Base64 exist?',
      options: [
        'To keep data secret',
        'To make data smaller',
        'To carry arbitrary bytes through systems that only accept text',
        'To make data faster to parse'
      ],
      answer: 2,
      explanation: 'Base64 makes data about one third larger and offers no secrecy. Its only job is to express any bytes using safe, printable characters.'
    },
    {
      question: 'JSON.stringify of { a: 1, b: undefined, c: new Map([[1, 2]]) } produces:',
      options: ['An error', '{"a":1,"b":null,"c":[[1,2]]}', '{"a":1,"c":{}}', '{"a":1,"b":"undefined","c":{}}'],
      answer: 2,
      explanation: 'An undefined property is omitted, and a Map has no enumerable properties so it becomes an empty object. Neither raises an error, which is why the loss is easy to miss.'
    },
    {
      question: 'A receiver reads a 4-byte length prefix that says 3,000,000,000. What should it do?',
      options: [
        'Wait until that many bytes arrive',
        'Allocate that much memory to be ready',
        'Refuse the message at once because it exceeds the maximum allowed size',
        'Round it down to a safe value and continue'
      ],
      answer: 2,
      explanation: 'The length comes from outside and cannot be trusted. Checking it against a maximum before buffering stops a cheap denial-of-service attack and a corrupted stream from eating memory.'
    },
    {
      question: 'The sender writes two messages with two separate send calls. What can the receiver on a TCP connection assume?',
      options: [
        'It will get two separate chunks, one per message',
        'It will get the bytes in order, but they may be cut or joined in any way',
        'It may get the messages in either order',
        'It will get exactly one chunk'
      ],
      answer: 1,
      explanation: 'TCP guarantees order and delivery of the bytes, not the boundaries between sends. That is why a protocol on top of it needs framing.'
    }
  ],

  docs: [
    { title: 'RFC 4648: The Base16, Base32, and Base64 Data Encodings', url: 'https://www.rfc-editor.org/rfc/rfc4648' },
    { title: 'RFC 8259: The JSON Data Interchange Format', url: 'https://www.rfc-editor.org/rfc/rfc8259' },
    { title: 'MDN: DataView.prototype.getUint32 (reading numbers with a chosen byte order)', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/DataView/getUint32' },
    { title: 'MDN: TextDecoder fatal option (strict UTF-8 decoding)', url: 'https://developer.mozilla.org/en-US/docs/Web/API/TextDecoder/fatal' }
  ]
}

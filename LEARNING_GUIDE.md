# SyncLab Learning Guide

> Generated from `content/learn/` by `npm run docs:build`. Do not edit by hand: edit the content files instead.

Every topic follows the same twelve parts, so you always know where to look.

## Topics

- [Processes and the security boundary](#processes-and-the-security-boundary) (M0)
- [Supervising processes: crashes, restarts and backoff](#supervising-processes-crashes-restarts-and-backoff) (M1)
- [Serialization: from objects to bytes, and where messages begin and end](#serialization-from-objects-to-bytes-and-where-messages-begin-and-end) (M2)
- [Networking and TCP sockets: addresses, ports and connections](#networking-and-tcp-sockets-addresses-ports-and-connections) (M3)

## Processes and the security boundary

*Introduced in milestone M0.* SyncLab is several programs cooperating. Learn what a process is, why the UI is walled off from your files, and how the two sides talk.

### 1. Beginner-friendly explanation

A process is a running program. The operating system gives every process its own private memory and a number called a PID (process ID). One process cannot reach into another process's memory - the operating system enforces that wall.

When you start SyncLab, you are not running one program. You are running several processes that cooperate. Electron is a combination of two things: Chromium (the engine that draws web pages, the same one inside Google Chrome) and Node.js (a runtime that can read files, open network sockets and start other programs).

SyncLab splits the work between two kinds of process. The main process runs Node.js and is allowed to touch the operating system: windows, files, ports. The renderer process runs your user interface, which is a web page. We treat that page as untrusted and keep it in a sandbox: it cannot read files, start programs or open raw sockets.

The two sides talk through IPC (inter-process communication): the page sends a small message, the main process checks it, and sends an answer back. A tiny script called the preload script defines exactly which messages are allowed.

### 2. Why it exists

A web page is code that arrived from somewhere. Even in your own app, a page can be tricked into running someone else's code - for example through a pasted document or a bug in a library. If that page could read your files, a trick would become a break-in.

So Electron lets you shrink the page's powers to almost nothing and give it back only the few abilities you choose. This idea is called least privilege: every part gets the minimum access it needs. If the sandboxed page is ever compromised, the damage stops at the sandbox wall.

### 3. Real-world examples

- Google Chrome runs every tab in its own sandboxed process. A crash or exploit in one tab does not take down the browser or read your files.
- VS Code, Slack, Discord and many other desktop apps are Electron apps. Each has a main process and one or more renderer processes.
- Your computer's Task Manager (Windows) or Activity Monitor (macOS) lets you see these processes: an Electron app appears as a group of entries with the same name.

### 4. Architecture diagram: SyncLab process map

```text
  Renderer process               Main process (Node.js)
  (sandboxed web page)           (full operating-system access)
 +----------------------+      +------------------------------+
 |  React user interface|      |  creates windows             |
 |  no require()        | IPC  |  checks every request        |
 |  no files, no sockets|<---->|  reads files, uses the OS    |
 +----------+-----------+      +------------------------------+
            |  window.synclab
 +----------v-----------+
 |  Preload script      |  the only bridge: a short list of
 |  (tiny, typed)       |  named functions, nothing else
 +----------------------+
```

Arrows are messages. The page never touches the operating system directly.

### 5. Step-by-step experiment

1. Start SyncLab with "npm run dev". Open the Dashboard and find the "Security check" card.
2. Read each probe. They run real tests inside the page: is require() missing? Is process missing? Is JavaScript eval blocked? Does an outside web request fail?
3. In development mode press Ctrl+Shift+I (Windows) or Cmd+Option+I (macOS) to open the developer tools, click Console, and type: typeof require
4. Type: Object.keys(window.synclab) - this is the complete list of things the page may ask the main process to do.
5. While SyncLab is running, open a terminal and list its processes using the commands below. Count them.

### 6. Terminal commands

**macOS** - Lists processes whose command contains "electron": PID, parent PID, memory (KB) and command.

```
ps -ax -o pid,ppid,rss,command | grep -i "[e]lectron"
```

**Windows (PowerShell)** - PowerShell: lists Electron processes with their ID and memory in megabytes.

```
Get-Process | Where-Object { $_.ProcessName -match 'electron' } | Select-Object Id, ProcessName, @{n='MemMB';e={[math]::Round($_.WorkingSet64/1MB)}}
```

**macOS and Windows** - Prints the version of Node.js installed on your computer.

```
node -v
```

### 7. Expected output

```text
Example only - your PIDs, paths and sizes will differ:

  PID  PPID    RSS COMMAND
 8412  8391 151204 .../Electron --inspect ...            <- main process
 8440  8412 112876 .../Electron Helper (GPU) ...         <- draws pixels
 8441  8412  64300 .../Electron Helper (Renderer) ...    <- SyncLab UI
 8442  8412  48120 .../Electron Helper ... --type=utility
```

### 8. The output explained

- Several processes appear for one app. The one whose parent is your terminal (or the launcher) is the main process; the others have the main process as their PPID (parent), so they were started by it.
- The "Renderer" entry is the sandboxed page. The GPU process draws graphics. Utility processes do background work - from milestone 1 on, SyncLab's own servers will appear here as separate processes with their own PIDs.
- In the console, typeof require printing "undefined" proves the page has no Node.js. If it printed "function", the sandbox would be broken.

### 9. Common beginner mistakes

- Turning on nodeIntegration "to make things easier". That gives every script in the page full access to your computer.
- Exposing ipcRenderer directly to the page. The page could then send any message to any channel, defeating the allow-list.
- Trusting the data the page sends. Treat it like input from the internet: validate every field.
- Loading web pages from the internet in the same window as the app's own UI.
- Using file:// for the UI. A custom scheme (SyncLab uses app://) lets us attach security headers and check paths.

### 10. Challenge

Try to make the page read a file. In the developer console run: fetch("file:///etc/hosts") (macOS) or fetch("file:///C:/Windows/System32/drivers/etc/hosts") (Windows). It fails. Find the one line in src/main/security.ts that blocks it, and explain in two sentences why a page with no Node.js could still have tried.

### 11. Knowledge test

**Q1. Which part of SyncLab is allowed to read files on your disk?**

- a) The renderer (the UI page)
- b) The main process
- c) The preload script, always
- d) The CSS

*Answer: b.* Only the main process runs with full Node.js access. The renderer is sandboxed, and the preload script exposes only a few functions.

**Q2. In the page, typeof require is "undefined". What does that tell you?**

- a) The app is broken
- b) Node.js is not available to the page, so the sandbox is working
- c) JavaScript is turned off
- d) The preload script crashed

*Answer: b.* No require() means no Node.js modules (no fs, no child_process) are reachable from the page.

**Q3. Why does the main process validate IPC messages even though SyncLab's own UI sends them?**

- a) It is slower but prettier
- b) The page is untrusted: if it were compromised it could send anything
- c) Electron requires a schema for every message
- d) To make messages smaller

*Answer: b.* Security checks belong on the trusted side of the boundary. The main process cannot know the page is behaving.

### 12. Official documentation

- [Electron: Process model](https://www.electronjs.org/docs/latest/tutorial/process-model)
- [Electron: Security checklist](https://www.electronjs.org/docs/latest/tutorial/security)
- [Electron: Context isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation)
- [Electron: Process sandboxing](https://www.electronjs.org/docs/latest/tutorial/sandbox)
- [Electron: Inter-process communication](https://www.electronjs.org/docs/latest/tutorial/ipc)

## Supervising processes: crashes, restarts and backoff

*Introduced in milestone M1.* Programs crash, hang and get killed. Learn how a supervisor notices, restarts safely, and knows when to give up, by crashing a real process on purpose.

### 1. Beginner-friendly explanation

A process can end in two ways. It can exit because it was asked to (a clean exit, usually with exit code 0), or it can end unexpectedly: it crashes, the operating system kills it, or it gets stuck and stops responding. A supervisor is a small piece of code whose only job is to start other processes, watch them, and decide what to do when they end.

In SyncLab the main process is the supervisor and the lab-server is a child. They are separate operating-system processes with separate memory. If the child crashes, the main process, and your window, keep working. That is the main reason to run risky or long-running work in a child process.

Restarting a crashed child sounds simple, but a naive "restart immediately, forever" loop is dangerous. If the child crashes the moment it starts, the supervisor would restart it hundreds of times per second and burn the CPU. So SyncLab's supervisor uses exponential backoff: wait 0.5 seconds before the first restart, 1 second before the second, 2 seconds before the third, and so on up to a limit. After five crashes in a row it gives up and shows the state "failed", because a problem that keeps repeating needs a person, not another restart.

A crash is easy to notice because the operating system tells you the process ended. A hang is harder: the process is alive, using no CPU or spinning, and answering nothing. The only way to detect it is to ask. The supervisor sends a "ping" message every two seconds and expects a "pong" within one second. Three missed answers in a row mean the child is stuck, so it is killed and restarted. This is called a health check.

### 2. Why it exists

Real systems fail constantly. A server runs out of memory, hits a bug, or loses a dependency. The question is not whether a process will die but what happens next. Without supervision, the feature that process provided is simply gone until a person notices.

Backoff and give-up limits exist because automatic recovery can itself cause damage. A process that crashes in a tight loop can fill disks with logs, hammer a database that is trying to recover, or hide a real bug behind constant restarts. Good supervisors are persistent but not reckless.

Graceful shutdown (ask first, kill only after a grace period) exists so a process can finish writing a file or close a connection properly. Forced kill is the safety net for processes that ignore the request.

### 3. Real-world examples

- systemd on Linux, launchd on macOS and the Windows Service Control Manager all supervise background services and restart them according to configurable rules.
- Kubernetes restarts crashed containers with exponential backoff; the status "CrashLoopBackOff" literally means a container is in the waiting period between restarts.
- Erlang and Elixir are built around supervision trees: processes are expected to crash, and supervisors with restart limits are the main way systems stay reliable.
- Web browsers run each tab in its own process. When a tab crashes you see a "sad tab" page, and the rest of the browser carries on.

### 4. Architecture diagram: The life of a supervised process

```text
            start             "ready" message
  stopped ---------> starting ----------------> running <----+
     ^                  |                        |  |        |
     |         no "ready" in time          crash |  | hang:  | restart
     |                  |                  (exit)|  | 3 missed| after
     |                  v                        v  v pings   | backoff
     |                crash ------------------> backoff ------+
     |                                            |
     |  stop request:  "shutdown" message,        | too many crashes in a row
     |  then kill after the grace period          v
     +--------------------------------------- failed (needs a person)

  backoff delays:  0.5 s -> 1 s -> 2 s -> 4 s -> 8 s (capped), give up after 5 in a row
```

Every arrow is something the supervisor really does. You can trigger the crash and hang transitions with the buttons in the Systems Explorer.

### 5. Step-by-step experiment

1. Start SyncLab and open Systems Explorer in the sidebar. In "Supervised processes", the lab-server should be running, with a PID.
2. In the process table below it, find that same PID. It is tagged "supervised: lab-server". Compare with Task Manager (Windows) or Activity Monitor (macOS): the same PID appears there.
3. Click Ping. The answer time is measured by the main process with a high-resolution clock; expect a fraction of a millisecond to a few milliseconds.
4. Click "Crash it". Watch the state go to "backoff" with a countdown, then to "running" with a NEW PID. Look at "Last exit": it says UNEXPECTED, exited with code 1.
5. Click "Crash it" again immediately after each restart. The countdown grows: 0.5 s, 1 s, 2 s... After five crashes in a row the state becomes "failed" and nothing restarts it. Click Start to bring it back; that resets the counter.
6. Click "Hang it (15 s)". The state stays "running" because the process did not crash, but after about six seconds the health becomes "unresponsive" and the supervisor kills and restarts it. Last exit explains why.
7. Open the Dashboard and read the event log. Every step above was logged: launch, ready, fault requested, crashed, restarting after backoff, unresponsive.
8. Advanced: end the lab-server's PID yourself from Task Manager (Details tab) or with the command below, and watch the supervisor treat it exactly like a crash.

### 6. Terminal commands

**Windows (PowerShell)** - List the Electron processes with their PIDs and start times, to compare with the Systems Explorer table.

```
Get-Process | Where-Object { $_.ProcessName -match 'electron' } | Select-Object Id, ProcessName, StartTime
```

**macOS** - List Electron processes: PID, parent PID and how long each has been running.

```
ps -ax -o pid,ppid,etime,command | grep -i "[e]lectron"
```

**Windows (PowerShell)** - ENDS a process. Only use the PID that SyncLab shows for the lab-server. SyncLab will treat it as a crash and restart it.

```
Stop-Process -Id <PID-of-lab-server>
```

**macOS** - ENDS a process (sends it SIGTERM). Only use the PID that SyncLab shows for the lab-server.

```
kill <PID-of-lab-server>
```

### 7. Expected output

```text
service launching        service=lab-server pid=8412
service ready            service=lab-server pid=8412
fault requested: crash   service=lab-server pid=8412
service crashed; restarting after backoff   reason="exited with code 1" restart=1 of=5 delayMs=500
service launching        service=lab-server pid=9120
service ready            service=lab-server pid=9120
fault requested: crash   service=lab-server pid=9120
service crashed; restarting after backoff   reason="exited with code 1" restart=2 of=5 delayMs=1000
...
service keeps crashing; giving up   service=lab-server consecutiveCrashes=6 maxRestarts=5
```

### 8. The output explained

- Each line is one decision the supervisor made. "launching" means the operating system was asked to create the process; "ready" means the child itself reported that it finished starting (a process can exist without being usable yet).
- The PID changes after every restart. A restart is not the same process coming back; it is a brand-new process with new memory. Anything the old one held in memory is gone, which is why important data must live on disk or be re-sent.
- delayMs doubles with each restart. That is exponential backoff in action. "restart=2 of=5" shows how close the supervisor is to giving up.
- Your PIDs and times will be different. The shape (crash, backoff, new PID, longer backoff, give up) will not.

### 9. Common beginner mistakes

- Restarting immediately in a loop. A bug that crashes at startup then turns into a CPU-burning restart storm. Always add a delay and a limit.
- Treating "the process exists" as "the process works". A hung process still shows up in Task Manager. Only a health check (ask and expect an answer) reveals it.
- Never giving up. A supervisor that restarts forever can hide a real problem. A "failed" state that a person must look at is a feature.
- Killing without asking first. A forced kill can cut off a half-written file. Ask politely, wait a grace period, then kill.
- Assuming the new process remembers anything. State held only in memory is lost on every crash.

### 10. Challenge

Predict, then check: if you click "Crash it" four times, each time right after the restart finishes, how long in total has the supervisor spent waiting between crashes? (Add the delays: 0.5, 1, 2, 4 seconds.) Then do it and read the timestamps in the Dashboard event log. Bonus: the supervisor resets the crash counter after the child stays up for 20 seconds. Crash it, wait 25 seconds, crash it again, and explain why the delay is back to 0.5 seconds.

### 11. Knowledge test

**Q1. The lab-server child process crashes. What happens to SyncLab's window?**

- a) It closes, because the child and main process share memory
- b) It keeps working, because the child is a separate process with its own memory
- c) It freezes until the child restarts
- d) It shows a blank page

*Answer: b.* Processes have separate memory and the operating system isolates them. A crash in one does not directly affect another, which is the main reason to run risky work in a child process.

**Q2. Why does the supervisor wait longer before each restart (0.5 s, 1 s, 2 s...)?**

- a) To make the demo look slower
- b) Because the operating system requires a delay
- c) So a process that crashes instantly cannot restart in a tight loop and exhaust the CPU
- d) To give the child more memory

*Answer: c.* Exponential backoff slows repeated restarts so a persistent failure does not become a restart storm, and it gives whatever was wrong time to clear.

**Q3. A process is alive in Task Manager but stops answering messages. How can a supervisor detect this?**

- a) It cannot; only crashes can be detected
- b) By checking the process list for its PID
- c) With health checks: send a ping regularly and treat missing answers as a failure
- d) By reading its memory

*Answer: c.* The process list only shows that a process exists. Only asking it something and expecting an answer in time shows that it is working.

**Q4. After the supervisor restarts the lab-server, the PID is different. What does that tell you?**

- a) A new, separate process was created; nothing in the old one's memory survived
- b) The old process was renamed
- c) The operating system reassigns PIDs randomly every few seconds
- d) The supervisor made a mistake

*Answer: a.* A restart creates a new process with a new PID and fresh memory. Anything important has to be stored on disk or re-sent.

### 12. Official documentation

- [Electron: utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process)
- [Erlang/OTP: Supervisor behaviour (restart intensity and strategies)](https://www.erlang.org/doc/system/sup_princ.html)
- [Kubernetes: Pod lifecycle (restart policy and backoff)](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

## Serialization: from objects to bytes, and where messages begin and end

*Introduced in milestone M2.* A network carries only bytes. Learn how text becomes bytes (UTF-8), how bytes become safe text (Base64), what JSON loses, how to design a binary format, why messages need framing, and why every incoming message must be validated.

### 1. Beginner-friendly explanation

A network cable, a pipe between two processes and a file on disk all carry the same thing: bytes, which are numbers from 0 to 255. They do not carry strings, objects, dates or emoji. Serialization is the agreement that turns a value in your program into bytes on one side and back into a value on the other side. If the two sides disagree about the agreement, the result is garbage or an error.

Text is the first example. UTF-8 is the agreement for turning characters into bytes. The letter "h" is one byte (68 in hexadecimal). The letter "é" is two bytes (c3 a9). Most Chinese characters are three bytes and emoji are four. So "héllo" has 5 characters but 6 bytes, and JavaScript's .length says something else again (it counts UTF-16 units, which are different from both). Message limits, buffers and length fields are always about bytes.

Bytes are awkward to write down, so they are often shown as hexadecimal (two characters per byte) or Base64 (four characters for every three bytes, using only letters, digits, + and /). Base64 exists so that arbitrary bytes can travel through places that only accept text, such as JSON, email or a web address. It is not encryption: anyone can decode it.

JSON is the most common text format for structured data, and it is a deliberate subset of what JavaScript can hold. undefined, NaN, Date, Map, Set, BigInt and functions either disappear, change, or throw. Integers beyond 2^53 lose precision before JSON is even involved. The lab runs the real JSON.stringify and JSON.parse so you can see each case.

When size and speed matter, programs design a binary format: a fixed layout such as "1 byte version, 1 byte kind, 4 bytes id, ...". Multi-byte numbers need an agreed byte order, called endianness. Network protocols use big-endian (most significant byte first). Reading with the wrong order does not fail: it silently gives you a different number.

Finally, a stream such as TCP has no message boundaries. If you send "hello" and then "world", the receiver may get "helloworld" in one piece, or "hel" and "loworld", or any other cut. Framing puts the boundaries back: either a length in front of each message, or a delimiter such as a newline after it. The receiver must buffer bytes until a whole message has arrived, and must never assume that one chunk equals one message.

Anything that arrives from outside is untrusted. Validation checks it in layers, cheapest first: size, then encoding, then syntax, then nesting depth, then the schema (the exact fields and types expected). Rejecting early is both safer and cheaper.

### 2. Why it exists

Two programs can only cooperate if they agree on what the bytes mean. Standards such as UTF-8, Base64 and JSON exist so that programs written by different people in different languages can exchange data without a private agreement.

The byte-versus-character distinction is a classic source of real bugs: a "50 character" limit that is really 50 bytes truncates names in the middle of a letter; a database column that is "255 bytes" holds fewer characters than expected for non-English text.

Framing exists because TCP was designed to be a reliable stream, not a message service. Chunk boundaries depend on timing, buffer sizes and network conditions, so code that works on your laptop, where each send usually arrives whole, breaks on a real network.

Validation exists because the sender may be buggy, outdated or hostile. A length field that says "4 gigabytes follow" must be refused before memory is allocated for it. A deeply nested value can exhaust a parser. An unknown extra field may be an attempt to smuggle something past a check.

### 3. Real-world examples

- HTTP/1.1 frames a message body with a Content-Length header (a length prefix) or with chunked encoding (length-prefixed chunks).
- Redis, SMTP and many chat protocols are line based: each message ends with a newline (or carriage return and newline), which is delimiter framing.
- WebSocket frames every message with a small binary header that includes its length. You will see it in M4.
- Email attachments and data: URLs use Base64 so that binary files can pass through text-only systems. JSON Web Tokens use the URL-safe variant, Base64url.
- Yjs, the CRDT library used in M6, sends updates as compact binary data rather than JSON, for size and speed.

### 4. Architecture diagram: From a value to bytes on the wire, and back

```text
  sender                                                    receiver
  ------                                                    --------
  value  {type:"chat", id:7, text:"héllo"}                  value (validated)
    |                                                            ^
    | JSON.stringify                                  schema check (zod)
    v                                                            |
  text   {"type":"chat","id":7,"text":"héllo"}              depth check
    |                                                            |
    | UTF-8 encode  (é = c3 a9)                          JSON.parse (syntax)
    v                                                            |
  bytes  7b 22 74 ... 68 c3 a9 6c 6c 6f ...                 UTF-8 decode (strict)
    |                                                            |
    | frame: 00 00 00 2a  + bytes     (length prefix)      size check
    v                                                            |
  stream ===== chunk ===== chunk ===== chunk =====> buffer until a whole frame
         (cut anywhere by the network: the receiver must cope)
```

Each step on the left has an exact mirror on the right. The Serialization Lab lets you run every one of them and break them on purpose.

### 5. Step-by-step experiment

1. Open Serialization Lab from the sidebar. On "Text & UTF-8", keep the default text. Compare the three numbers: characters, JavaScript length, bytes on the wire. They differ because of the emoji and the accented letter.
2. Click the "Emoji" preset and read the table: one emoji is one character, two JavaScript units, four bytes. Then click "Lose the last byte" with strict decoding on, and read the error. Turn strict decoding off and see the quiet replacement character instead.
3. Open "Base64 & hex". Type "Man". In "How Base64 works" you should see the bits 01001101 01100001 01101110 regrouped as 010011 010110 000101 101110, which become T, W, F, u. Then type "hello" and check the result against the command below.
4. In the decoder box, delete one character from the Base64 text. The decoder reports the exact problem rather than guessing.
5. Open "JSON". Click each row of the gallery: undefined, NaN, Date, BigInt, Map. For each, predict first whether the data survives, then read the verdict. Edit the JSON editor to add a trailing comma and read the error.
6. Open "Binary format". Keep the defaults and look at the coloured bytes. Switch between big-endian and little-endian: only the id and length fields change. Click "read as little-endian" while the format is big-endian: the id changes silently. Then click "corrupt version" and read the error.
7. Open "Framing". Use the default messages with "length prefix" and chunk size 5. Read the table: some chunks complete no message, some complete one. Now try chunk size 1, then 64, then "random cuts" several times. The streaming decoder always finds the same three messages. The naive receiver in the last card does not.
8. Still in "Framing", switch to "newline delimiter" and type a message containing two lines. The first line becomes two messages, because the newline is the boundary. This is why delimiter framing cannot carry arbitrary text.
9. Open "Validation". Click each preset in turn and watch which stage fails first: truncated JSON fails at syntax, the deep nesting at depth, "Wrong types" at schema with the path of every bad field, "Too big" at size before anything is parsed.

### 6. Terminal commands

**Windows (PowerShell)** - Print the UTF-8 bytes of a string in hexadecimal. Read-only.

```
[BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes('héllo'))
```

**macOS** - Print the UTF-8 bytes of a string in hexadecimal, with the text alongside. Read-only.

```
printf 'héllo' | xxd
```

**Windows (PowerShell)** - Encode the bytes of a string as Base64.

```
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('hello'))
```

**macOS** - Encode as Base64. Use printf, not echo, because echo adds a newline byte that changes the result.

```
printf 'hello' | base64
```

**macOS and Windows** - See what JSON drops or changes, using the same Node.js that powers SyncLab. On Windows PowerShell, if the quotes cause trouble, run it from the lab's JSON tab instead.

```
node -e "console.log(JSON.stringify({ a: undefined, b: NaN, c: new Map([[1, 2]]) }))"
```

### 7. Expected output

```text
Windows:  68-C3-A9-6C-6C-6F
macOS:    00000000: 68c3 a96c 6c6f                      h..llo

Base64 of "hello":  aGVsbG8=

JSON of { a: undefined, b: NaN, c: Map }:  {"b":null,"c":{}}

Framing "hello" + "héllo" with a 4-byte length prefix, in 5-byte chunks:
  chunk 1: 00 00 00 05 68            -> no message yet, 5 bytes waiting
  chunk 2: 65 6c 6c 6f 00            -> "hello" complete, 1 byte waiting
  chunk 3: 00 00 06 68 c3            -> no message yet, 6 bytes waiting
  chunk 4: a9 6c 6c 6f               -> "héllo" complete, 0 bytes waiting
```

### 8. The output explained

- 68-C3-A9-6C-6C-6F is "héllo". The first byte, 68, is "h"; the pair C3 A9 is the single letter é; then 6C 6C 6F is "llo". Six bytes for five characters.
- aGVsbG8= is the five bytes of "hello" regrouped into 6-bit pieces and written with 8 characters. The "=" at the end is padding because five is not a multiple of three.
- The JSON line shows the silent losses: the property a (undefined) vanished, NaN became null, and the Map became an empty object. No error was raised for any of them.
- In the framing trace, notice that chunk boundaries fall in the middle of the length field and in the middle of the letter é. The decoder keeps the unfinished bytes (the "waiting" count includes the 4 length bytes) and only reports a message when it has a whole one. The chunking is simulated by the lab, to show what a real network is allowed to do.

### 9. Common beginner mistakes

- Counting characters when the limit is in bytes. Use the byte length of the encoded text for every size limit and length field.
- Assuming one network chunk is one message. It works on a fast local test and fails in production. Always buffer and frame.
- Using the newline delimiter for data that may contain newlines. Either escape them (JSON does) or use a length prefix.
- Trusting a length field. A hostile or corrupt length can ask you to wait for, or allocate, gigabytes. Set a maximum and refuse before buffering.
- Calling Base64 "encryption". It hides nothing. It only changes the alphabet.
- Forgetting the byte order. A number written big-endian and read little-endian does not raise an error, it just becomes a different number.
- Decoding leniently and moving on. Replacement characters (�) hide damaged data. Decode strictly when correctness matters.
- Sending large integer ids as JSON numbers. Anything above 2^53 loses precision; send it as a string.
- Parsing first and checking later. Check the size before parsing and the shape before using.

### 10. Challenge

Design a new message kind for the binary format on paper: "cursor", carrying an id (4 bytes) and two 16-bit numbers x and y. Write down the offset and length of every field, then predict the total size and the bytes for id 1, x 258 and y 3 in big-endian. Check your arithmetic against the Binary tab by using the closest existing kind, and explain how the receiver would know it is looking at a cursor message and not a chat message. Bonus: with length-prefix framing, what is the largest message a 4-byte prefix can announce, and why should a receiver refuse most of that range?

### 11. Knowledge test

**Q1. The text "héllo" has 5 characters. How many bytes does it take in UTF-8?**

- a) 5
- b) 6
- c) 10
- d) It depends on the computer

*Answer: b.* Only é needs two bytes (c3 a9); h, l, l and o need one each. UTF-8 gives the same bytes on every computer, which is the point of a standard.

**Q2. Why does Base64 exist?**

- a) To keep data secret
- b) To make data smaller
- c) To carry arbitrary bytes through systems that only accept text
- d) To make data faster to parse

*Answer: c.* Base64 makes data about one third larger and offers no secrecy. Its only job is to express any bytes using safe, printable characters.

**Q3. JSON.stringify of { a: 1, b: undefined, c: new Map([[1, 2]]) } produces:**

- a) An error
- b) {"a":1,"b":null,"c":[[1,2]]}
- c) {"a":1,"c":{}}
- d) {"a":1,"b":"undefined","c":{}}

*Answer: c.* An undefined property is omitted, and a Map has no enumerable properties so it becomes an empty object. Neither raises an error, which is why the loss is easy to miss.

**Q4. A receiver reads a 4-byte length prefix that says 3,000,000,000. What should it do?**

- a) Wait until that many bytes arrive
- b) Allocate that much memory to be ready
- c) Refuse the message at once because it exceeds the maximum allowed size
- d) Round it down to a safe value and continue

*Answer: c.* The length comes from outside and cannot be trusted. Checking it against a maximum before buffering stops a cheap denial-of-service attack and a corrupted stream from eating memory.

**Q5. The sender writes two messages with two separate send calls. What can the receiver on a TCP connection assume?**

- a) It will get two separate chunks, one per message
- b) It will get the bytes in order, but they may be cut or joined in any way
- c) It may get the messages in either order
- d) It will get exactly one chunk

*Answer: b.* TCP guarantees order and delivery of the bytes, not the boundaries between sends. That is why a protocol on top of it needs framing.

### 12. Official documentation

- [RFC 4648: The Base16, Base32, and Base64 Data Encodings](https://www.rfc-editor.org/rfc/rfc4648)
- [RFC 8259: The JSON Data Interchange Format](https://www.rfc-editor.org/rfc/rfc8259)
- [MDN: DataView.prototype.getUint32 (reading numbers with a chosen byte order)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/DataView/getUint32)
- [MDN: TextDecoder fatal option (strict UTF-8 decoding)](https://developer.mozilla.org/en-US/docs/Web/API/TextDecoder/fatal)

## Networking and TCP sockets: addresses, ports and connections

*Introduced in milestone M3.* How one program finds another over a network: IP addresses, subnets, names, ports, and the life of a real TCP connection from handshake to close, observed on your own computer.

### 1. Beginner-friendly explanation

To send data to another program you need to answer two questions: which computer, and which program on it. An IP address answers the first. IPv4 addresses are 32-bit numbers written as four bytes (192.168.1.10); IPv6 addresses are 128-bit numbers written in hexadecimal. A port number, from 0 to 65535, answers the second: a web server listens on port 443, an SSH server on 22, and your own program can choose almost any free port above 1023.

Addresses are grouped into subnets. 192.168.1.0/24 means "the first 24 bits name the network, the last 8 bits name the host", so the subnet holds 256 addresses, of which 254 are normal hosts (one is the network itself, one is the broadcast address). Some ranges are reserved: 127.0.0.0/8 (loopback) always means "this very computer", and 10.x.x.x, 172.16-31.x.x and 192.168.x.x are private ranges that your router hides behind one public address.

People type names, not numbers, so the Domain Name System (DNS) turns names into addresses. A program asks the operating system's resolver, which consults the local hosts file (that is how "localhost" works with no internet), caches, and finally a DNS server.

TCP is the protocol that most programs use to talk reliably. A connection is opened with a three-step handshake (SYN, SYN-ACK, ACK) between a client and a server that is listening on a port. The server's port is known in advance; the client's port is an "ephemeral" one the operating system picks for that one connection. A connection is therefore identified by four numbers: client address and port, server address and port. Once open, each side has a socket, which is simply the program's handle on its end of the connection, and can read and write bytes.

TCP guarantees that every byte arrives, once and in order, or you get an error. It does not keep your messages apart: it is a stream. Two writes can arrive as one chunk, and one write can arrive as several. That is why the framing from the Serialization Lab matters: this lab feeds real TCP chunks to the same decoder.

Closing has two forms. A polite close sends a FIN, meaning "I have finished sending"; the other side finishes and closes too. An abort sends an RST (reset), which discards unsent data and makes the other side see an error ("connection reset"). Trying to connect to a port where nothing listens is answered with an RST as well, which programs report as "connection refused".

### 2. Why it exists

Every collaborative app, from a chat to a shared document, is programs on different computers exchanging bytes over connections. Knowing what an address, a port, a handshake and a reset are is what lets you read an error such as ECONNREFUSED or EADDRINUSE and know where to look.

Ports exist so that one computer can run many network programs at once. Without them, the operating system could not tell whether an incoming byte belongs to your browser, your database or your editor.

The stream nature of TCP exists because it is the most flexible and reliable base: higher-level protocols (HTTP, WebSocket, database protocols) decide for themselves what a "message" is and add framing on top.

Loopback exists so that programs can talk to each other on one machine using exactly the same code as over a network. That is why you can learn real networking here without any network at all.

### 3. Real-world examples

- A web browser opens a TCP connection to port 443 of a server, from an ephemeral port such as 52144, and then sends an HTTPS request over it.
- A database such as PostgreSQL listens on port 5432. Your application connects to it from an ephemeral port and keeps the connection open for many queries.
- "EADDRINUSE: address already in use :::3000" is what a development server prints when a previous copy is still listening on that port.
- Your home router gives devices private addresses (192.168.x.x) and translates them (NAT) to one public address when they reach the internet, which is why you cannot normally connect straight into a phone or laptop from outside.
- Docker, Kubernetes and cloud networks are built from the same ideas: subnets (CIDR blocks), ports, and services listening on addresses.

### 4. Architecture diagram: One TCP connection, from start to finish

```text
   client (port 52144, chosen by the OS)           server (listening on 127.0.0.1:5000)
   ------------------------------------           ------------------------------------
   connect() ------------ SYN ------------------>   (listening: waiting for connections)
             <---------- SYN-ACK ---------------
             ------------- ACK ---------------->   accept(): a NEW socket for this client
                                                    (the listener keeps listening)
   write("hello\n") ----- bytes ------------->    data event: a chunk arrives
                                                    decoder finds the message "hello"
             <---------- "echo: hello\n" -------   write(reply)

   polite close:   end() ------- FIN ---------->   "end" event, server finishes too
                             <------- FIN -------
   or abort:       resetAndDestroy() --- RST -->   error: ECONNRESET

   Nothing listening?   connect() ---- SYN ---->   machine answers RST -> ECONNREFUSED
```

The arrows are what the operating system really does. The Socket Lab shows the events your program sees: connect, data, end, close, error, with real timestamps.

### 5. Step-by-step experiment

1. Open Networking Playground in the sidebar. In "Your computer's network interfaces", find the row with Loopback (127.0.0.1). Click your Wi-Fi or Ethernet row too: its kind (usually Private network) and the explanation appear underneath.
2. In "Addresses and subnets", keep 192.168.1.10/24 and read the network, broadcast and usable host count (254). Change the prefix to /26, then /30, and predict each result before reading it. Try 8.8.8.8 (public), 169.254.1.1 (link-local) and ::1 (IPv6 loopback).
3. In "Names become addresses", resolve localhost. Then resolve example.com. If you have no internet, notice that the first still works and the second fails: the hosts file answered one, a DNS server was needed for the other.
4. In "Ports", type 8080 and click "Is it free on this computer?" Start something that uses it, or use the Socket Lab's server below, then check again.
5. Open Socket Lab. Click "Start server" with port 0 and newline framing. Read the log: listening on 127.0.0.1 and a port the operating system chose.
6. Click "Connect". Find in the log the client's ephemeral port and the server's accepted connection from that same port. In the Connections table, both ends appear with the ports reversed.
7. Send the default three messages with "one write per message". Each message is echoed back. Then send them again with "all in one write" and compare the Chunks column and the log: how many chunks reached the server this time?
8. Choose "small pieces, 20 ms apart" with a piece size of 1. The server receives many small chunks, yet decodes the same messages. This is the streaming decoder from the Serialization Lab working on real TCP.
9. Connect a second client and set its framing to "length prefix" while the server expects newline. Send a message. The server cannot make sense of it, reports a protocol error and drops that connection: that is the correct behaviour for a server.
10. Open "Hostile experiment", choose a length-prefix server and client, and send ff ff ff ff. The server refuses an announced 4 GB message instantly instead of waiting for it.
11. Click Close (FIN) on a client and read the log: FIN sent, FIN received, both closed. Connect again and click Abort (RST): the other side reports a reset instead.
12. Stop the server, then click Connect once more to its old port. The operating system itself refuses: "connection refused". Nothing in this app made that error up.

### 6. Terminal commands

**Windows (PowerShell)** - List every TCP port being listened on, with the process ID that owns it. Read-only. Start the Socket Lab server first and find its port in the list.

```
Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress, LocalPort, OwningProcess
```

**macOS** - List every TCP port being listened on and the program that owns it. Read-only.

```
lsof -nP -iTCP -sTCP:LISTEN
```

**Windows (PowerShell)** - Show your network adapters and addresses, to compare with the Networking Playground.

```
ipconfig
```

**macOS** - Show your IPv4 addresses, to compare with the Networking Playground.

```
ifconfig | grep "inet "
```

**Windows (PowerShell)** - Resolve a name the way programs do, then send one test packet to it. localhost answers even without internet.

```
ping -n 1 localhost
```

**macOS** - Resolve a name the way programs do, then send one test packet to it. localhost answers even without internet.

```
ping -c 1 localhost
```

### 7. Expected output

```text
server          listening     listening on 127.0.0.1:54123 (newline framing). Only this computer can reach it.
client #1       connecting    connecting to 127.0.0.1:54123 (the operating system picks our own port)
server #2       accept        accepted a connection from 127.0.0.1:54870 (their ephemeral port)
client #1       connect       connected: our port 54870 (ephemeral) to 127.0.0.1:54123. The handshake (SYN, SYN-ACK, ACK) is done.
client #1       write         14 bytes written (all 2 messages in ONE write)
server #2       data          chunk of 14 bytes arrived: "hello\nworld\n"
server #2       frame         message 1 decoded: "hello"
server #2       frame         message 2 decoded: "world"
client #1       fin-sent      sent FIN: we have finished sending (a polite close)...
server #2       fin-received  the other side sent FIN: it has finished sending
server #2       close         connection closed (closed normally); 14 bytes in, 28 bytes out
```

### 8. The output explained

- The numbers 54123 and 54870 will differ on your computer. The server's port was chosen by the operating system (port 0 means "pick one"); the client's port is the ephemeral one picked for that single connection.
- The connection numbers (#1 and #2) are the lab's own labels: the same TCP connection is two sockets, one at each end, so it has two numbers.
- The write of 14 bytes and the data chunk of 14 bytes match here because both messages travelled together. With separate writes or small pieces you may see several chunks. How the bytes are grouped is decided by the operating system, which is the whole point: the decoder handles any grouping.
- The server's 28 bytes out are the two replies ("echo: hello\n" and "echo: world\n"). FIN from the client and FIN received on the server are the two halves of the same polite close.

### 9. Common beginner mistakes

- Assuming one write on the sender is one read on the receiver. TCP keeps the order of bytes, not the boundaries of writes.
- Using localhost, 127.0.0.1 and 0.0.0.0 as if they meant the same. 127.0.0.1 is reachable only from this computer; 0.0.0.0 as a listening address means "every interface", which exposes the server to the whole network. The Socket Lab uses 127.0.0.1 on purpose.
- Forgetting that a name can resolve to IPv6 first: "localhost" may be ::1, while the server only listens on 127.0.0.1, producing "connection refused".
- Treating "connection refused" as a network problem. It usually means the machine is reachable and nothing is listening on that port: a wrong port, or a server that is not running.
- Starting a server twice on the same port (EADDRINUSE). Only one program may listen on a port at a time.
- Assuming a closed connection can be reused. After close, a new connection is a new handshake with a new ephemeral port.
- Not handling errors and resets. A peer can vanish at any time; every socket needs an error handler and a close handler.
- Confusing an IP address inside your home network with your public address. Private addresses such as 192.168.x.x mean nothing outside your network.

### 10. Challenge

Predict, then check. (1) A subnet is 10.20.30.0/27. What are its broadcast address and its number of usable hosts? Verify in the calculator. (2) In the Socket Lab, start a newline server, connect one client and note its ephemeral port. Close it with FIN, connect a new client and compare the ephemeral ports. Do they repeat? Why would the operating system avoid reusing one immediately? (3) With a length-prefix server, send the hex bytes 00 00 00 05 68 65 and then, in a second action, 6c 6c 6f. Explain what the server logged between the two actions and why the message only appears after the second.

### 11. Knowledge test

**Q1. What does the port number identify?**

- a) The computer
- b) The network cable
- c) The program on that computer that should receive the data
- d) The speed of the connection

*Answer: c.* The IP address finds the computer; the port finds the program (more exactly, the socket) on it. A connection is identified by both addresses and both ports.

**Q2. A subnet is written 192.168.1.0/24. How many addresses can be given to ordinary machines?**

- a) 256
- b) 254
- c) 24
- d) 128

*Answer: b.* 24 network bits leave 8 host bits: 256 addresses. The first (192.168.1.0) names the network and the last (192.168.1.255) is the broadcast address, so 254 remain for hosts.

**Q3. A client connects to a port where no program is listening. What happens?**

- a) It waits forever
- b) The operating system answers with a reset and the program sees "connection refused"
- c) The data is delivered to a random program
- d) The connection succeeds and is closed later

*Answer: b.* A machine with no listener on that port refuses the connection attempt at once (it sends RST). The error ECONNREFUSED therefore means "reachable, but nothing is listening there".

**Q4. The sender writes three messages with three separate write calls. What can the receiver on a TCP connection rely on?**

- a) Three separate chunks, one per message
- b) The bytes arrive in order and without loss, but they may be grouped into chunks in any way
- c) The messages may arrive in a different order
- d) At most one message per second

*Answer: b.* TCP preserves the order and completeness of the byte stream, not the boundaries between writes. A protocol on top must add framing, as in the Serialization Lab.

**Q5. What is the difference between closing with FIN and aborting with RST?**

- a) None, they are two names for the same thing
- b) FIN says "I have finished sending" and lets pending data arrive; RST abandons the connection and the other side sees an error
- c) RST is faster and always better
- d) FIN can only be sent by servers

*Answer: b.* A FIN is a polite end of one direction of the stream. An RST throws the connection away immediately, discarding unsent data, and the peer reports a reset (ECONNRESET).

### 12. Official documentation

- [RFC 9293: Transmission Control Protocol (TCP)](https://www.rfc-editor.org/rfc/rfc9293)
- [RFC 1918: Address Allocation for Private Internets](https://www.rfc-editor.org/rfc/rfc1918)
- [Node.js: net module (TCP servers and sockets)](https://nodejs.org/api/net.html)
- [Node.js: dns module (dns.lookup uses the operating system resolver)](https://nodejs.org/api/dns.html)

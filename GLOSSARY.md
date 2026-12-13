# SyncLab Glossary

> Generated from `content/glossary.ts` by `npm run docs:build`.

**Backoff (exponential)**
: A retry strategy that waits longer after each failure (for example 0.5 s, 1 s, 2 s, 4 s) so repeated failures cannot overload the system.

**Base64**
: A way to write any bytes using only 64 safe text characters (A-Z, a-z, 0-9, + and /). Every 3 bytes become 4 characters, so the text is about a third bigger. It is not encryption.

**Broadcast address**
: The last address of a subnet (all host bits 1). A packet sent to it is delivered to every machine on that network.

**Byte**
: A number from 0 to 255 (8 bits). Files and network messages are sequences of bytes.

**Child process**
: A process started by another process (its parent). It has its own memory, so a crash in the child does not directly crash the parent.

**Chromium**
: The open-source web-page engine inside Google Chrome. Electron bundles it to draw the user interface.

**CIDR (subnet notation)**
: Writing a subnet as an address and a prefix length, such as 192.168.1.0/24: the first 24 bits name the network and the remaining bits name hosts.

**Client-server model**
: A way of organising programs: a server waits for connections on a known port, and clients connect to it and send requests.

**Code point**
: The number Unicode gives to a character, written like U+00E9 for é. A code point is not the same as a byte: UTF-8 stores each one in 1 to 4 bytes.

**Content Security Policy (CSP)**
: A set of rules, sent with a web page, that tells the browser engine which scripts, styles, images and network connections the page may use. Everything else is blocked.

**Context isolation**
: An Electron setting that runs the preload script and the web page in separate JavaScript worlds, so the page cannot tamper with the preload script's objects.

**Custom protocol**
: An address scheme that an app defines itself (SyncLab uses app://synclab/). It lets the app control exactly how its files are served.

**DNS (Domain Name System)**
: The system that turns names such as example.com into IP addresses. Programs usually ask the operating system, which checks the hosts file, caches and DNS servers.

**Electron**
: A framework for building desktop apps with web technologies. It bundles Chromium (for the interface) and Node.js (for operating-system access).

**Endianness**
: The order in which the bytes of a multi-byte number are written. Big-endian writes the most significant byte first (network order); little-endian writes it last.

**Ephemeral port**
: A temporary port number the operating system picks for the client side of one connection, usually from a high range such as 49152-65535.

**Event loop**
: The cycle a JavaScript program runs on: take the next waiting task, run it, repeat. While one task runs for a long time, nothing else can run, so the program seems frozen.

**Event-loop lag**
: How long after its scheduled time a timer actually fires. Near zero means the program is idle and responsive; large values mean something kept it busy.

**Exit code**
: A number a process returns when it ends. By convention 0 means success and anything else means an error.

**FIN**
: The TCP signal meaning "I have finished sending". It is the polite way to close one direction of a connection.

**Framing**
: Marking where one message ends and the next begins inside a stream of bytes, for example with a length prefix or a delimiter.

**Handshake (TCP)**
: The three steps (SYN, SYN-ACK, ACK) that open a TCP connection before any data is sent.

**Health check**
: A regular question sent to a running process (a ping) with a time limit for the answer. Missing answers mean the process is stuck even though it has not crashed.

**IP address**
: A number that identifies a network interface so data can be routed to it: 32 bits in IPv4 (192.168.1.10), 128 bits in IPv6.

**IPC (inter-process communication)**
: Messages passed between separate processes. In SyncLab, the UI page and the main process talk over IPC.

**JSON**
: A text format for structured data (objects, arrays, strings, numbers, true, false, null). It cannot express everything JavaScript can, such as undefined, Map, Date or BigInt.

**Least privilege**
: A security principle: give every part of a system only the access it needs and nothing more.

**Length prefix**
: A framing method: each message starts with a number saying how many bytes follow. The receiver reads the number, then exactly that many bytes.

**Loopback**
: The address 127.0.0.1 (IPv6: ::1) that always means "this computer". Traffic to it never leaves the machine.

**Main process**
: The Electron process that runs Node.js with full operating-system access. It creates windows and handles requests from the UI.

**NAT**
: Network address translation: a router shares one public address among many devices that have private addresses, rewriting addresses and ports as traffic passes.

**Node.js**
: A JavaScript runtime that can read files, use the network and start programs, outside a web browser.

**Origin**
: The combination of scheme, host and port that identifies where a web page came from. Browsers apply security rules per origin.

**Path traversal**
: An attack that uses sequences like ../ to escape a folder and read files that should be off limits.

**Payload**
: The useful content of a message, as opposed to the framing or header information around it.

**PID**
: Process ID: the number the operating system uses to identify a running process.

**Port**
: A number from 0 to 65535 that says which program on a computer should receive the data. Together with the IP address it identifies one end of a connection.

**Preload script**
: A small script that runs before the page loads, with limited access to Electron. SyncLab uses it to expose a short, named list of functions to the page.

**Process**
: A running program, with its own private memory and PID.

**Renderer process**
: The Electron process that draws a window's web page. SyncLab runs it sandboxed, without Node.js.

**RST (reset)**
: The TCP signal that abandons a connection at once. It is also what a machine answers when you connect to a port where nothing is listening ("connection refused").

**Sandbox**
: A restricted environment enforced by the operating system that limits what a process can do, such as reading files or starting programs.

**Schema validation**
: Checking that data has exactly the expected shape and types before using it.

**Serialization**
: Turning a value in memory into bytes that can be sent or stored, so that another program can turn them back into a value.

**Socket**
: A program's handle on one end of a network connection (or on a listening port). You read and write bytes through it.

**Stream**
: Bytes that arrive in order with no built-in message boundaries. TCP is a stream: how the bytes are split into chunks on arrival is not under your control.

**Supervisor**
: Code that starts other processes, watches them, and decides what to do when they stop: restart, wait, or give up.

**TCP**
: A protocol that provides a reliable, ordered stream of bytes between two programs. It does not keep message boundaries.

**UDP**
: A protocol that sends independent datagrams with no connection and no guarantee of delivery or order. Used where speed matters more than completeness.

**UTF-8**
: The standard way to turn text into bytes. ASCII characters take 1 byte; other characters take 2 to 4. Almost all web and network text uses it.

**Utility process**
: An Electron child process that runs Node.js without any window. SyncLab uses one to host its lab servers.

**Validation**
: Checking that incoming data is acceptable before using it: not too big, correctly encoded, well formed, not too deeply nested, and with exactly the expected fields.

**Working set**
: The part of a process's memory currently held in your computer's physical RAM. Task Manager shows it as Memory.

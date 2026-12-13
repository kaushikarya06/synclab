# SyncLab Command Cheatsheet

> Generated from `content/commands.ts` and `content/learn/` by `npm run docs:build`. Every command is read-only.

## Command reference

### List running processes

*Processes.* See which programs are running, their IDs and how much memory they use.

**macOS syntax**

```
ps -ax -o pid,ppid,rss,command
```

**Windows (PowerShell) syntax**

```
Get-Process
```

**macOS example**

```
ps -ax -o pid,ppid,rss,command | grep -i "[e]lectron"
```

**Windows example**

```
Get-Process | Where-Object { $_.ProcessName -match 'electron' } | Select-Object Id, ProcessName, WorkingSet64
```

**Expected output**

```text
  PID  PPID    RSS COMMAND
 8412  8391 151204 .../Electron ...
 8441  8412  64300 .../Electron Helper (Renderer) ...
```

PID identifies the process, PPID is its parent. RSS (resident set size) is memory in kilobytes. The [e] in the grep pattern stops grep from matching its own command line.

### See when a process started and how long it has run

*Processes.* Tell a long-running process from a freshly restarted one, for example after a supervisor restarts it.

**macOS syntax**

```
ps -o pid,etime,command -p <pid>
```

**Windows (PowerShell) syntax**

```
Get-Process -Id <pid> | Select-Object Id, ProcessName, StartTime
```

**macOS example**

```
ps -o pid,etime,command -p $$
```

**Windows example**

```
Get-Process -Id $PID | Select-Object Id, ProcessName, StartTime
```

**Expected output**

```text
  PID     ELAPSED COMMAND
 8412       05:17 -zsh
```

ELAPSED (macOS) is how long the process has been running, as [[dd-]hh:]mm:ss. A freshly restarted process has a small elapsed time and a new PID. $$ (macOS shell) and $PID (PowerShell) are the shell's own process ID, so this example is always safe to run.

### Check Node.js and npm versions

*Environment.* Confirm the toolchain needed to run SyncLab is installed.

**macOS syntax**

```
node -v && npm -v
```

**Windows (PowerShell) syntax**

```
node -v; npm -v
```

**macOS example**

```
node -v && npm -v
```

**Windows example**

```
node -v; npm -v
```

**Expected output**

```text
v24.22.3
10.9.9
```

node -v prints the Node.js version, npm -v the package manager version. SyncLab needs Node.js 22.12 or newer; your numbers may differ.

### Find where a program is installed

*Filesystem.* See which file runs when you type a command.

**macOS syntax**

```
which <program>
```

**Windows (PowerShell) syntax**

```
where.exe <program>
```

**macOS example**

```
which node
```

**Windows example**

```
where.exe node
```

**Expected output**

```text
/usr/local/bin/node
```

Your shell searches the folders in the PATH environment variable in order and shows the first match. Useful when two versions of a tool are installed.

### Follow a log file live

*Logs.* Watch new lines appear at the end of SyncLab's log file as they are written.

**macOS syntax**

```
tail -f <file>
```

**Windows (PowerShell) syntax**

```
Get-Content <file> -Wait -Tail 20
```

**macOS example**

```
tail -f ~/Library/Logs/SyncLab/synclab.log
```

**Windows example**

```
Get-Content "$env:APPDATA\SyncLab\logs\synclab.log" -Wait -Tail 20
```

**Expected output**

```text
{"ts":"2026-11-27T13:49:11.045Z","level":"info","scope":"main","msg":"app ready", ...}
```

Each line is one JSON object (JSON Lines). Press Ctrl+C to stop following. The Dashboard's Event log shows the same entries; the exact file path is shown in the Runtime card.

### See the UTF-8 bytes of some text

*Encoding.* Check for yourself how many bytes a piece of text takes on the wire.

**macOS syntax**

```
printf '<text>' | xxd
```

**Windows (PowerShell) syntax**

```
[BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes('<text>'))
```

**macOS example**

```
printf 'héllo' | xxd
```

**Windows example**

```
[BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes('héllo'))
```

**Expected output**

```text
macOS:   00000000: 68c3 a96c 6c6f                      h..llo
Windows: 68-C3-A9-6C-6C-6F
```

Five characters, six bytes: the letter é is the two bytes c3 a9 in UTF-8, and every other letter is one byte. xxd prints bytes in hexadecimal (with the text on the right); the PowerShell version prints the same bytes separated by dashes. Both are read-only.

### Encode text as Base64

*Encoding.* Turn bytes into safe text, and compare with the Base64 tab of the Serialization Lab.

**macOS syntax**

```
printf '<text>' | base64
```

**Windows (PowerShell) syntax**

```
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('<text>'))
```

**macOS example**

```
printf 'hello' | base64
```

**Windows example**

```
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('hello'))
```

**Expected output**

```text
aGVsbG8=
```

Five bytes become eight characters: groups of 3 bytes become 4 characters, and the = at the end is padding for the incomplete last group. Use printf, not echo, on macOS: echo adds a newline, which would change the bytes and the result. Base64 is not encryption; anyone can reverse it.

### See which programs are listening for connections

*Network.* Find out which ports are taken and by whom, for example to see the Socket Lab server or to diagnose "address already in use".

**macOS syntax**

```
lsof -nP -iTCP -sTCP:LISTEN
```

**Windows (PowerShell) syntax**

```
Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress, LocalPort, OwningProcess
```

**macOS example**

```
lsof -nP -iTCP -sTCP:LISTEN
```

**Windows example**

```
Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress, LocalPort, OwningProcess
```

**Expected output**

```text
macOS:
COMMAND   PID USER  FD  TYPE NODE NAME
SyncLab  8412 you   23u IPv4  TCP 127.0.0.1:54123 (LISTEN)

Windows:
LocalAddress LocalPort OwningProcess
127.0.0.1         54123          8412
```

Each line is a socket in the LISTEN state: an address, a port and the process that owns it. 127.0.0.1 means only this computer can connect; 0.0.0.0 or :: would mean every network interface. Match the process ID with the Systems Explorer or Task Manager. The command only reads; it changes nothing.

### Show this computer's IP addresses

*Network.* Compare the operating system's own report with the Networking Playground.

**macOS syntax**

```
ifconfig | grep "inet "
```

**Windows (PowerShell) syntax**

```
ipconfig
```

**macOS example**

```
ifconfig | grep "inet "
```

**Windows example**

```
ipconfig
```

**Expected output**

```text
macOS:
	inet 127.0.0.1 netmask 0xff000000
	inet 192.168.1.20 netmask 0xffffff00 broadcast 192.168.1.255

Windows (excerpt):
Wireless LAN adapter Wi-Fi:
   IPv4 Address. . . . . . . . . . . : 192.168.1.20
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
```

255.255.255.0 and 0xffffff00 are the netmask for a /24 subnet. The broadcast address is the network with all host bits set to 1. Your numbers will differ.

## Commands used in experiments

### Processes and the security boundary (M0)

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

### Supervising processes: crashes, restarts and backoff (M1)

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

### Serialization: from objects to bytes, and where messages begin and end (M2)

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

### Networking and TCP sockets: addresses, ports and connections (M3)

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

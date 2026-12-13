import type { Topic } from '../../types'

export const tcpSockets: Topic = {
  id: 'tcp-sockets',
  title: 'Networking and TCP sockets: addresses, ports and connections',
  milestone: 'M3',
  summary:
    'How one program finds another over a network: IP addresses, subnets, names, ports, and the life of a real TCP connection from handshake to close, observed on your own computer.',

  explanation: [
    'To send data to another program you need to answer two questions: which computer, and which program on it. An IP address answers the first. IPv4 addresses are 32-bit numbers written as four bytes (192.168.1.10); IPv6 addresses are 128-bit numbers written in hexadecimal. A port number, from 0 to 65535, answers the second: a web server listens on port 443, an SSH server on 22, and your own program can choose almost any free port above 1023.',
    'Addresses are grouped into subnets. 192.168.1.0/24 means "the first 24 bits name the network, the last 8 bits name the host", so the subnet holds 256 addresses, of which 254 are normal hosts (one is the network itself, one is the broadcast address). Some ranges are reserved: 127.0.0.0/8 (loopback) always means "this very computer", and 10.x.x.x, 172.16-31.x.x and 192.168.x.x are private ranges that your router hides behind one public address.',
    'People type names, not numbers, so the Domain Name System (DNS) turns names into addresses. A program asks the operating system\'s resolver, which consults the local hosts file (that is how "localhost" works with no internet), caches, and finally a DNS server.',
    'TCP is the protocol that most programs use to talk reliably. A connection is opened with a three-step handshake (SYN, SYN-ACK, ACK) between a client and a server that is listening on a port. The server\'s port is known in advance; the client\'s port is an "ephemeral" one the operating system picks for that one connection. A connection is therefore identified by four numbers: client address and port, server address and port. Once open, each side has a socket, which is simply the program\'s handle on its end of the connection, and can read and write bytes.',
    'TCP guarantees that every byte arrives, once and in order, or you get an error. It does not keep your messages apart: it is a stream. Two writes can arrive as one chunk, and one write can arrive as several. That is why the framing from the Serialization Lab matters: this lab feeds real TCP chunks to the same decoder.',
    'Closing has two forms. A polite close sends a FIN, meaning "I have finished sending"; the other side finishes and closes too. An abort sends an RST (reset), which discards unsent data and makes the other side see an error ("connection reset"). Trying to connect to a port where nothing listens is answered with an RST as well, which programs report as "connection refused".'
  ],

  why: [
    'Every collaborative app, from a chat to a shared document, is programs on different computers exchanging bytes over connections. Knowing what an address, a port, a handshake and a reset are is what lets you read an error such as ECONNREFUSED or EADDRINUSE and know where to look.',
    'Ports exist so that one computer can run many network programs at once. Without them, the operating system could not tell whether an incoming byte belongs to your browser, your database or your editor.',
    'The stream nature of TCP exists because it is the most flexible and reliable base: higher-level protocols (HTTP, WebSocket, database protocols) decide for themselves what a "message" is and add framing on top.',
    'Loopback exists so that programs can talk to each other on one machine using exactly the same code as over a network. That is why you can learn real networking here without any network at all.'
  ],

  examples: [
    'A web browser opens a TCP connection to port 443 of a server, from an ephemeral port such as 52144, and then sends an HTTPS request over it.',
    'A database such as PostgreSQL listens on port 5432. Your application connects to it from an ephemeral port and keeps the connection open for many queries.',
    '"EADDRINUSE: address already in use :::3000" is what a development server prints when a previous copy is still listening on that port.',
    'Your home router gives devices private addresses (192.168.x.x) and translates them (NAT) to one public address when they reach the internet, which is why you cannot normally connect straight into a phone or laptop from outside.',
    'Docker, Kubernetes and cloud networks are built from the same ideas: subnets (CIDR blocks), ports, and services listening on addresses.'
  ],

  diagram: {
    title: 'One TCP connection, from start to finish',
    art: [
      '   client (port 52144, chosen by the OS)           server (listening on 127.0.0.1:5000)',
      '   ------------------------------------           ------------------------------------',
      '   connect() ------------ SYN ------------------>   (listening: waiting for connections)',
      '             <---------- SYN-ACK ---------------',
      '             ------------- ACK ---------------->   accept(): a NEW socket for this client',
      '                                                    (the listener keeps listening)',
      '   write("hello\\n") ----- bytes ------------->    data event: a chunk arrives',
      '                                                    decoder finds the message "hello"',
      '             <---------- "echo: hello\\n" -------   write(reply)',
      '',
      '   polite close:   end() ------- FIN ---------->   "end" event, server finishes too',
      '                             <------- FIN -------',
      '   or abort:       resetAndDestroy() --- RST -->   error: ECONNRESET',
      '',
      '   Nothing listening?   connect() ---- SYN ---->   machine answers RST -> ECONNREFUSED'
    ].join('\n'),
    caption:
      'The arrows are what the operating system really does. The Socket Lab shows the events your program sees: connect, data, end, close, error, with real timestamps.'
  },

  experiment: [
    'Open Networking Playground in the sidebar. In "Your computer\'s network interfaces", find the row with Loopback (127.0.0.1). Click your Wi-Fi or Ethernet row too: its kind (usually Private network) and the explanation appear underneath.',
    'In "Addresses and subnets", keep 192.168.1.10/24 and read the network, broadcast and usable host count (254). Change the prefix to /26, then /30, and predict each result before reading it. Try 8.8.8.8 (public), 169.254.1.1 (link-local) and ::1 (IPv6 loopback).',
    'In "Names become addresses", resolve localhost. Then resolve example.com. If you have no internet, notice that the first still works and the second fails: the hosts file answered one, a DNS server was needed for the other.',
    'In "Ports", type 8080 and click "Is it free on this computer?" Start something that uses it, or use the Socket Lab\'s server below, then check again.',
    'Open Socket Lab. Click "Start server" with port 0 and newline framing. Read the log: listening on 127.0.0.1 and a port the operating system chose.',
    'Click "Connect". Find in the log the client\'s ephemeral port and the server\'s accepted connection from that same port. In the Connections table, both ends appear with the ports reversed.',
    'Send the default three messages with "one write per message". Each message is echoed back. Then send them again with "all in one write" and compare the Chunks column and the log: how many chunks reached the server this time?',
    'Choose "small pieces, 20 ms apart" with a piece size of 1. The server receives many small chunks, yet decodes the same messages. This is the streaming decoder from the Serialization Lab working on real TCP.',
    'Connect a second client and set its framing to "length prefix" while the server expects newline. Send a message. The server cannot make sense of it, reports a protocol error and drops that connection: that is the correct behaviour for a server.',
    'Open "Hostile experiment", choose a length-prefix server and client, and send ff ff ff ff. The server refuses an announced 4 GB message instantly instead of waiting for it.',
    'Click Close (FIN) on a client and read the log: FIN sent, FIN received, both closed. Connect again and click Abort (RST): the other side reports a reset instead.',
    'Stop the server, then click Connect once more to its old port. The operating system itself refuses: "connection refused". Nothing in this app made that error up.'
  ],

  commands: [
    {
      os: 'windows',
      command: 'Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress, LocalPort, OwningProcess',
      note: 'List every TCP port being listened on, with the process ID that owns it. Read-only. Start the Socket Lab server first and find its port in the list.'
    },
    {
      os: 'macos',
      command: 'lsof -nP -iTCP -sTCP:LISTEN',
      note: 'List every TCP port being listened on and the program that owns it. Read-only.'
    },
    {
      os: 'windows',
      command: 'ipconfig',
      note: 'Show your network adapters and addresses, to compare with the Networking Playground.'
    },
    {
      os: 'macos',
      command: 'ifconfig | grep "inet "',
      note: 'Show your IPv4 addresses, to compare with the Networking Playground.'
    },
    {
      os: 'windows',
      command: 'ping -n 1 localhost',
      note: 'Resolve a name the way programs do, then send one test packet to it. localhost answers even without internet.'
    },
    {
      os: 'macos',
      command: 'ping -c 1 localhost',
      note: 'Resolve a name the way programs do, then send one test packet to it. localhost answers even without internet.'
    }
  ],

  expectedOutput: [
    'server          listening     listening on 127.0.0.1:54123 (newline framing). Only this computer can reach it.',
    'client #1       connecting    connecting to 127.0.0.1:54123 (the operating system picks our own port)',
    'server #2       accept        accepted a connection from 127.0.0.1:54870 (their ephemeral port)',
    'client #1       connect       connected: our port 54870 (ephemeral) to 127.0.0.1:54123. The handshake (SYN, SYN-ACK, ACK) is done.',
    'client #1       write         14 bytes written (all 2 messages in ONE write)',
    'server #2       data          chunk of 14 bytes arrived: "hello\\nworld\\n"',
    'server #2       frame         message 1 decoded: "hello"',
    'server #2       frame         message 2 decoded: "world"',
    'client #1       fin-sent      sent FIN: we have finished sending (a polite close)...',
    'server #2       fin-received  the other side sent FIN: it has finished sending',
    'server #2       close         connection closed (closed normally); 14 bytes in, 28 bytes out'
  ].join('\n'),

  outputExplained: [
    'The numbers 54123 and 54870 will differ on your computer. The server\'s port was chosen by the operating system (port 0 means "pick one"); the client\'s port is the ephemeral one picked for that single connection.',
    'The connection numbers (#1 and #2) are the lab\'s own labels: the same TCP connection is two sockets, one at each end, so it has two numbers.',
    'The write of 14 bytes and the data chunk of 14 bytes match here because both messages travelled together. With separate writes or small pieces you may see several chunks. How the bytes are grouped is decided by the operating system, which is the whole point: the decoder handles any grouping.',
    'The server\'s 28 bytes out are the two replies ("echo: hello\\n" and "echo: world\\n"). FIN from the client and FIN received on the server are the two halves of the same polite close.'
  ],

  mistakes: [
    'Assuming one write on the sender is one read on the receiver. TCP keeps the order of bytes, not the boundaries of writes.',
    'Using localhost, 127.0.0.1 and 0.0.0.0 as if they meant the same. 127.0.0.1 is reachable only from this computer; 0.0.0.0 as a listening address means "every interface", which exposes the server to the whole network. The Socket Lab uses 127.0.0.1 on purpose.',
    'Forgetting that a name can resolve to IPv6 first: "localhost" may be ::1, while the server only listens on 127.0.0.1, producing "connection refused".',
    'Treating "connection refused" as a network problem. It usually means the machine is reachable and nothing is listening on that port: a wrong port, or a server that is not running.',
    'Starting a server twice on the same port (EADDRINUSE). Only one program may listen on a port at a time.',
    'Assuming a closed connection can be reused. After close, a new connection is a new handshake with a new ephemeral port.',
    'Not handling errors and resets. A peer can vanish at any time; every socket needs an error handler and a close handler.',
    'Confusing an IP address inside your home network with your public address. Private addresses such as 192.168.x.x mean nothing outside your network.'
  ],

  challenge:
    'Predict, then check. (1) A subnet is 10.20.30.0/27. What are its broadcast address and its number of usable hosts? Verify in the calculator. (2) In the Socket Lab, start a newline server, connect one client and note its ephemeral port. Close it with FIN, connect a new client and compare the ephemeral ports. Do they repeat? Why would the operating system avoid reusing one immediately? (3) With a length-prefix server, send the hex bytes 00 00 00 05 68 65 and then, in a second action, 6c 6c 6f. Explain what the server logged between the two actions and why the message only appears after the second.',

  quiz: [
    {
      question: 'What does the port number identify?',
      options: ['The computer', 'The network cable', 'The program on that computer that should receive the data', 'The speed of the connection'],
      answer: 2,
      explanation: 'The IP address finds the computer; the port finds the program (more exactly, the socket) on it. A connection is identified by both addresses and both ports.'
    },
    {
      question: 'A subnet is written 192.168.1.0/24. How many addresses can be given to ordinary machines?',
      options: ['256', '254', '24', '128'],
      answer: 1,
      explanation: '24 network bits leave 8 host bits: 256 addresses. The first (192.168.1.0) names the network and the last (192.168.1.255) is the broadcast address, so 254 remain for hosts.'
    },
    {
      question: 'A client connects to a port where no program is listening. What happens?',
      options: ['It waits forever', 'The operating system answers with a reset and the program sees "connection refused"', 'The data is delivered to a random program', 'The connection succeeds and is closed later'],
      answer: 1,
      explanation: 'A machine with no listener on that port refuses the connection attempt at once (it sends RST). The error ECONNREFUSED therefore means "reachable, but nothing is listening there".'
    },
    {
      question: 'The sender writes three messages with three separate write calls. What can the receiver on a TCP connection rely on?',
      options: [
        'Three separate chunks, one per message',
        'The bytes arrive in order and without loss, but they may be grouped into chunks in any way',
        'The messages may arrive in a different order',
        'At most one message per second'
      ],
      answer: 1,
      explanation: 'TCP preserves the order and completeness of the byte stream, not the boundaries between writes. A protocol on top must add framing, as in the Serialization Lab.'
    },
    {
      question: 'What is the difference between closing with FIN and aborting with RST?',
      options: [
        'None, they are two names for the same thing',
        'FIN says "I have finished sending" and lets pending data arrive; RST abandons the connection and the other side sees an error',
        'RST is faster and always better',
        'FIN can only be sent by servers'
      ],
      answer: 1,
      explanation: 'A FIN is a polite end of one direction of the stream. An RST throws the connection away immediately, discarding unsent data, and the peer reports a reset (ECONNRESET).'
    }
  ],

  docs: [
    { title: 'RFC 9293: Transmission Control Protocol (TCP)', url: 'https://www.rfc-editor.org/rfc/rfc9293' },
    { title: 'RFC 1918: Address Allocation for Private Internets', url: 'https://www.rfc-editor.org/rfc/rfc1918' },
    { title: 'Node.js: net module (TCP servers and sockets)', url: 'https://nodejs.org/api/net.html' },
    { title: 'Node.js: dns module (dns.lookup uses the operating system resolver)', url: 'https://nodejs.org/api/dns.html' }
  ]
}

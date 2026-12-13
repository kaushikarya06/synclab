import type { Topic } from '../../types'

export const processSupervision: Topic = {
  id: 'process-supervision',
  title: 'Supervising processes: crashes, restarts and backoff',
  milestone: 'M1',
  summary:
    'Programs crash, hang and get killed. Learn how a supervisor notices, restarts safely, and knows when to give up, by crashing a real process on purpose.',

  explanation: [
    'A process can end in two ways. It can exit because it was asked to (a clean exit, usually with exit code 0), or it can end unexpectedly: it crashes, the operating system kills it, or it gets stuck and stops responding. A supervisor is a small piece of code whose only job is to start other processes, watch them, and decide what to do when they end.',
    'In SyncLab the main process is the supervisor and the lab-server is a child. They are separate operating-system processes with separate memory. If the child crashes, the main process, and your window, keep working. That is the main reason to run risky or long-running work in a child process.',
    'Restarting a crashed child sounds simple, but a naive "restart immediately, forever" loop is dangerous. If the child crashes the moment it starts, the supervisor would restart it hundreds of times per second and burn the CPU. So SyncLab\'s supervisor uses exponential backoff: wait 0.5 seconds before the first restart, 1 second before the second, 2 seconds before the third, and so on up to a limit. After five crashes in a row it gives up and shows the state "failed", because a problem that keeps repeating needs a person, not another restart.',
    'A crash is easy to notice because the operating system tells you the process ended. A hang is harder: the process is alive, using no CPU or spinning, and answering nothing. The only way to detect it is to ask. The supervisor sends a "ping" message every two seconds and expects a "pong" within one second. Three missed answers in a row mean the child is stuck, so it is killed and restarted. This is called a health check.'
  ],

  why: [
    'Real systems fail constantly. A server runs out of memory, hits a bug, or loses a dependency. The question is not whether a process will die but what happens next. Without supervision, the feature that process provided is simply gone until a person notices.',
    'Backoff and give-up limits exist because automatic recovery can itself cause damage. A process that crashes in a tight loop can fill disks with logs, hammer a database that is trying to recover, or hide a real bug behind constant restarts. Good supervisors are persistent but not reckless.',
    'Graceful shutdown (ask first, kill only after a grace period) exists so a process can finish writing a file or close a connection properly. Forced kill is the safety net for processes that ignore the request.'
  ],

  examples: [
    'systemd on Linux, launchd on macOS and the Windows Service Control Manager all supervise background services and restart them according to configurable rules.',
    'Kubernetes restarts crashed containers with exponential backoff; the status "CrashLoopBackOff" literally means a container is in the waiting period between restarts.',
    'Erlang and Elixir are built around supervision trees: processes are expected to crash, and supervisors with restart limits are the main way systems stay reliable.',
    'Web browsers run each tab in its own process. When a tab crashes you see a "sad tab" page, and the rest of the browser carries on.'
  ],

  diagram: {
    title: 'The life of a supervised process',
    art: [
      '            start             "ready" message',
      '  stopped ---------> starting ----------------> running <----+',
      '     ^                  |                        |  |        |',
      '     |         no "ready" in time          crash |  | hang:  | restart',
      '     |                  |                  (exit)|  | 3 missed| after',
      '     |                  v                        v  v pings   | backoff',
      '     |                crash ------------------> backoff ------+',
      '     |                                            |',
      '     |  stop request:  "shutdown" message,        | too many crashes in a row',
      '     |  then kill after the grace period          v',
      '     +--------------------------------------- failed (needs a person)',
      '',
      '  backoff delays:  0.5 s -> 1 s -> 2 s -> 4 s -> 8 s (capped), give up after 5 in a row'
    ].join('\n'),
    caption:
      'Every arrow is something the supervisor really does. You can trigger the crash and hang transitions with the buttons in the Systems Explorer.'
  },

  experiment: [
    'Start SyncLab and open Systems Explorer in the sidebar. In "Supervised processes", the lab-server should be running, with a PID.',
    'In the process table below it, find that same PID. It is tagged "supervised: lab-server". Compare with Task Manager (Windows) or Activity Monitor (macOS): the same PID appears there.',
    'Click Ping. The answer time is measured by the main process with a high-resolution clock; expect a fraction of a millisecond to a few milliseconds.',
    'Click "Crash it". Watch the state go to "backoff" with a countdown, then to "running" with a NEW PID. Look at "Last exit": it says UNEXPECTED, exited with code 1.',
    'Click "Crash it" again immediately after each restart. The countdown grows: 0.5 s, 1 s, 2 s... After five crashes in a row the state becomes "failed" and nothing restarts it. Click Start to bring it back; that resets the counter.',
    'Click "Hang it (15 s)". The state stays "running" because the process did not crash, but after about six seconds the health becomes "unresponsive" and the supervisor kills and restarts it. Last exit explains why.',
    'Open the Dashboard and read the event log. Every step above was logged: launch, ready, fault requested, crashed, restarting after backoff, unresponsive.',
    'Advanced: end the lab-server\'s PID yourself from Task Manager (Details tab) or with the command below, and watch the supervisor treat it exactly like a crash.'
  ],

  commands: [
    {
      os: 'windows',
      command: "Get-Process | Where-Object { $_.ProcessName -match 'electron' } | Select-Object Id, ProcessName, StartTime",
      note: 'List the Electron processes with their PIDs and start times, to compare with the Systems Explorer table.'
    },
    {
      os: 'macos',
      command: 'ps -ax -o pid,ppid,etime,command | grep -i "[e]lectron"',
      note: 'List Electron processes: PID, parent PID and how long each has been running.'
    },
    {
      os: 'windows',
      command: 'Stop-Process -Id <PID-of-lab-server>',
      note: 'ENDS a process. Only use the PID that SyncLab shows for the lab-server. SyncLab will treat it as a crash and restart it.'
    },
    {
      os: 'macos',
      command: 'kill <PID-of-lab-server>',
      note: 'ENDS a process (sends it SIGTERM). Only use the PID that SyncLab shows for the lab-server.'
    }
  ],

  expectedOutput: [
    'service launching        service=lab-server pid=8412',
    'service ready            service=lab-server pid=8412',
    'fault requested: crash   service=lab-server pid=8412',
    'service crashed; restarting after backoff   reason="exited with code 1" restart=1 of=5 delayMs=500',
    'service launching        service=lab-server pid=9120',
    'service ready            service=lab-server pid=9120',
    'fault requested: crash   service=lab-server pid=9120',
    'service crashed; restarting after backoff   reason="exited with code 1" restart=2 of=5 delayMs=1000',
    '...',
    'service keeps crashing; giving up   service=lab-server consecutiveCrashes=6 maxRestarts=5'
  ].join('\n'),

  outputExplained: [
    'Each line is one decision the supervisor made. "launching" means the operating system was asked to create the process; "ready" means the child itself reported that it finished starting (a process can exist without being usable yet).',
    'The PID changes after every restart. A restart is not the same process coming back; it is a brand-new process with new memory. Anything the old one held in memory is gone, which is why important data must live on disk or be re-sent.',
    'delayMs doubles with each restart. That is exponential backoff in action. "restart=2 of=5" shows how close the supervisor is to giving up.',
    'Your PIDs and times will be different. The shape (crash, backoff, new PID, longer backoff, give up) will not.'
  ],

  mistakes: [
    'Restarting immediately in a loop. A bug that crashes at startup then turns into a CPU-burning restart storm. Always add a delay and a limit.',
    'Treating "the process exists" as "the process works". A hung process still shows up in Task Manager. Only a health check (ask and expect an answer) reveals it.',
    'Never giving up. A supervisor that restarts forever can hide a real problem. A "failed" state that a person must look at is a feature.',
    'Killing without asking first. A forced kill can cut off a half-written file. Ask politely, wait a grace period, then kill.',
    'Assuming the new process remembers anything. State held only in memory is lost on every crash.'
  ],

  challenge:
    'Predict, then check: if you click "Crash it" four times, each time right after the restart finishes, how long in total has the supervisor spent waiting between crashes? (Add the delays: 0.5, 1, 2, 4 seconds.) Then do it and read the timestamps in the Dashboard event log. Bonus: the supervisor resets the crash counter after the child stays up for 20 seconds. Crash it, wait 25 seconds, crash it again, and explain why the delay is back to 0.5 seconds.',

  quiz: [
    {
      question: 'The lab-server child process crashes. What happens to SyncLab\'s window?',
      options: [
        'It closes, because the child and main process share memory',
        'It keeps working, because the child is a separate process with its own memory',
        'It freezes until the child restarts',
        'It shows a blank page'
      ],
      answer: 1,
      explanation: 'Processes have separate memory and the operating system isolates them. A crash in one does not directly affect another, which is the main reason to run risky work in a child process.'
    },
    {
      question: 'Why does the supervisor wait longer before each restart (0.5 s, 1 s, 2 s...)?',
      options: [
        'To make the demo look slower',
        'Because the operating system requires a delay',
        'So a process that crashes instantly cannot restart in a tight loop and exhaust the CPU',
        'To give the child more memory'
      ],
      answer: 2,
      explanation: 'Exponential backoff slows repeated restarts so a persistent failure does not become a restart storm, and it gives whatever was wrong time to clear.'
    },
    {
      question: 'A process is alive in Task Manager but stops answering messages. How can a supervisor detect this?',
      options: [
        'It cannot; only crashes can be detected',
        'By checking the process list for its PID',
        'With health checks: send a ping regularly and treat missing answers as a failure',
        'By reading its memory'
      ],
      answer: 2,
      explanation: 'The process list only shows that a process exists. Only asking it something and expecting an answer in time shows that it is working.'
    },
    {
      question: 'After the supervisor restarts the lab-server, the PID is different. What does that tell you?',
      options: [
        'A new, separate process was created; nothing in the old one\'s memory survived',
        'The old process was renamed',
        'The operating system reassigns PIDs randomly every few seconds',
        'The supervisor made a mistake'
      ],
      answer: 0,
      explanation: 'A restart creates a new process with a new PID and fresh memory. Anything important has to be stored on disk or re-sent.'
    }
  ],

  docs: [
    { title: 'Electron: utilityProcess', url: 'https://www.electronjs.org/docs/latest/api/utility-process' },
    { title: 'Erlang/OTP: Supervisor behaviour (restart intensity and strategies)', url: 'https://www.erlang.org/doc/system/sup_princ.html' },
    { title: 'Kubernetes: Pod lifecycle (restart policy and backoff)', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/' }
  ]
}

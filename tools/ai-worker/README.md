# AI quiz worker (Mac mini)

`quiz-worker.mjs` lets the manual's **🤖 AI quiz** button use the Ollama model on the office Mac mini.

How it works: an admin clicks **🤖 AI quiz** in Quiz Builder, and the manual queues a job. This worker asks the
manual for work every 15 seconds, runs the job on the local model, and sends the result back. The manual saves it
as a **Draft** quiz. The worker only makes outgoing requests. Ollama stays private on the Mac, so no tunnel,
domain or open port is needed.

The same worker also runs **📝 Content Updates** (Admin → Content Updates): an admin gives new information for
one card of the manual, the model merges it into the card (or writes a new card, or a whole new department), and the admin reviews and approves the result in the
manual. Nothing extra has to be set up on the Mac for this. Approved updates are committed to GitHub by the
manual itself (Vercel settings `GITHUB_TOKEN`, and optionally `CONTENT_AUTHOR_NAME`, `CONTENT_AUTHOR_EMAIL`,
`CONTENT_COMMIT_TRAILER`).

It also answers the **💬 Ask the Manual** chatbot: the manual finds the parts of the manual that fit a staff
member's question and the model answers from them. Chat questions are taken before any other job, so an answer
usually comes within a minute even while quizzes are queued. Nothing extra has to be set up on the Mac.

## Requirements

- Node.js 18 or newer (`brew install node`)
- Ollama running, with `gpt-oss:20b` pulled. Set `OLLAMA_CONTEXT_LENGTH` to 32768 or more so long materials fit.
- The same random `QUIZ_API_KEY` set in two places: the Vercel project settings and on this Mac.

## Test run

```sh
MANUAL_URL=https://<the-manual>.vercel.app QUIZ_API_KEY=<key> node quiz-worker.mjs
```

It logs `quiz worker started …`. Then click **🤖 AI quiz** on a material in the manual. The log shows the job and
how long it took.

## Run at login (launchd)

1. Copy `quiz-worker.mjs` to `~/quiz-worker/quiz-worker.mjs`.
2. Create `~/Library/LaunchAgents/com.mirneurology.quiz-worker.plist`, filling in the paths, URL and key:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.mirneurology.quiz-worker</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/bin/node</string>
    <string>/Users/USERNAME/quiz-worker/quiz-worker.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>MANUAL_URL</key><string>https://THE-MANUAL.vercel.app</string>
    <key>QUIZ_API_KEY</key><string>THE-KEY</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/Users/USERNAME/quiz-worker/worker.log</string>
  <key>StandardErrorPath</key><string>/Users/USERNAME/quiz-worker/worker.log</string>
</dict>
</plist>
```

3. Run `chmod 600` on the plist, since it holds the key.
4. Start it with `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.mirneurology.quiz-worker.plist`.
5. Read the log with `tail -f ~/quiz-worker/worker.log`.
6. Stop it with `launchctl bootout gui/$(id -u)/com.mirneurology.quiz-worker`.

## Optional settings

| Variable | Default | Meaning |
|---|---|---|
| `OLLAMA_URL` | `http://127.0.0.1:11434/v1` | OpenAI-compatible model endpoint |
| `AI_MODEL` | the manual's choice, `gpt-oss:20b` | use a different local model |
| `POLL_SECONDS` | `15` | how often to ask for work |
| `JOB_TIMEOUT_MINUTES` | `18` | give up on a single model call after this long |

The manual runs only one job at a time. A job that fails is retried once. If the worker stops mid-job, the job is
given back after 20 minutes.

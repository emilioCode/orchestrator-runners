# orchestrator-runners

![orchestrator-runners: one node that branches into three runners](docs/banner.png)

[![Release](https://img.shields.io/github/v/release/emilioCode/orchestrator-runners?color=4a9eff&label=release)](https://github.com/emilioCode/orchestrator-runners/releases) [![CI](https://github.com/emilioCode/orchestrator-runners/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/emilioCode/orchestrator-runners/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-50c98a)](LICENSE) [![Claude Code mod](https://img.shields.io/badge/Claude_Code-mod-d97757)](https://claude.com/claude-code)

🌐 **English** · [Español](README.es.md)

A Claude Code mod that has Claude hand your tasks to subagents ("runners"), or splits one between several in parallel, and shows their tokens, time, estimated cost and files live.

![Launching three runners, opening one beside the list, and seeing the changes of one of its files](docs/demo-en.gif)

*A real session, sped up; the path and the limit percentages are sample values.*

## ✨ Highlights

| Feature | What you get |
| --- | --- |
| 🤖 **Automatic mode** | Type as usual: Claude hands its work to subagents, and the panel shows them |
| 🚀 **Parallel runners** | One command splits the task and launches a runner for each part |
| 📊 **Live progress** | A progress bar, model, effort, tokens, time and cost for each runner |
| 📂 **Files and changes** | Click a runner to see its files, and a file to see its lines |
| 🌿 **Isolated work** | Each `/runners` runner has its own git worktree; nothing is merged for you |
| 💰 **Costs and limits** | Session cost, token burn, and your 5-hour and 7-day limits |
| 🛑 **Command brake** | Claude Code asks you before a runner's dangerous command, in your folder or in a worktree |

## 📦 Install

In Claude Code:

```
/plugin install orchestrator-runners --marketplace emilioCode/orchestrator-runners
```

Tested with Claude Code 2.1.358 in a terminal. Runners need a git repository with at least one commit.

## ⌨️ Commands

| Command | What it does |
| --- | --- |
| 🚀 `/runners 3 <task>` | Splits the task into up to 3 parts and launches one runner for each |
| 📋 `/runners status` | Shows status, model, tokens, time and estimated cost |
| 💰 `/runners panel` | Opens the costs pane |
| ⏹️ `/runners stop [id]` | Stops one runner, or all of them |
| 🧹 `/runners clean` | Removes the worktrees with nothing to lose, and says why it keeps the others |
| 🌐 `/runners lang <en\|es>` | Changes the language |
| 🤖 `/runners auto <on\|off>` | Turns automatic mode on or off (on by default) |

### Keys and buttons

The keys work while the panel or pane has the focus.

| Key | Button | What it does |
| --- | --- | --- |
| `v` | **Tree** / **List** | Switches between the two views; your choice is remembered |
| `c` | **Costs** | Opens the costs pane |
| `p` `n` | **Previous** / **Next** | Changes page when there are many runners |
| `b` | **Back** | Goes back from a file to its runner |
| `x` | **Close** | Closes the pane |
| | `[-]` | Folds the panel |
| | `EN \| ES` | Changes the language |

## 📂 A runner's files

![A runner opened in its own pane, beside the list](docs/files-en.png)

Click a changed file to see its lines:

![The lines a runner added and removed in a file](docs/changes-en.png)

*The path and the limit percentages are sample values. In the pane, a file that another runner also changed shows in yellow.*

## 🔍 How it works

### 📨 Sending tasks from another session

The panel shows the name of its session. In another Claude Code session on the same computer, say something like "send this task to the session <name>". The message arrives here, and in automatic mode Claude hands it to subagents. `/rename` gives the session a name that does not change. A message from another session does not carry your permissions: this session may still ask you before acting.

### 🤖 Automatic mode

- You type as usual. Claude is told to hand each task to subagents, with the context of your conversation, and to answer short questions itself. It is an instruction, not a lock: now and then Claude may do something itself.
- Every subagent Claude starts shows in the panel, also with the mode off.
- These subagents work **directly in your folder**, not in a worktree: their changes are there at once, and two of them may overwrite each other.
- The exception: if you ask for **separate branches or PRs in parallel**, or for isolation, Claude is told to give each of those subagents its own worktree under `.claude/worktrees/`, with its own branch. Claude Code creates it, from the commit its `worktree.baseRef` setting says (by default the latest main branch), without your uncommitted changes. Claude Code removes it if the subagent leaves no changes; otherwise it stays. The mod never removes it on its own.
- In your folder, a subagent's files are those it used with `Read`, `Edit` and `Write`: changes made by shell commands are not listed, and a file's lines may include your own uncommitted changes to it. A subagent in its own worktree lists every change there, commits included, and `status` and its pane show the path.
- Delegating uses more tokens than doing the work in the main conversation. `maxRunners` does not limit these subagents.

### 📊 The panel

🔵 working · 🟢 done · 🔴 failed

In the list and the tree, a runner at work has a moving blue mark (`⠋`) in the terminal and the desktop app, and a still `●` elsewhere or when you ask for less motion. An ended one shows `✓`, `✗` or `■`.

- It is always above the prompt, even before you launch anything. It sums up the runners, their tokens, time and cost, and your usage limits (5 hours and 7 days). It has a colored frame, with the runners in one of their own, and the session's name on top. In a short terminal the frames go, so that the runners fit.
- It lists up to five runners a page, fewer in a short terminal. Failures of the latest launch come first, then the runners at work, then the ended ones.
- The **progress bar** counts steps, not time: each runner plans its own steps and reports each one it finishes, through a small tool hidden from your main conversation. A part that is one long file may fill its bar all at once, and a runner that reports nothing shows an empty bar until it ends. The reports use a few extra tokens.
- Each row shows the runner's tokens, time and estimated cost in aligned columns. In a narrow terminal the time leaves every row, so that the titles keep their room; the total time above and the opened runner keep it.
- Each runner shows its **model, with its version** (`sonnet 5.6`, `haiku 3.5`), **and effort** (`low`, `med`, `high`, `xhigh`, `max`). The effort is the one its latest request carried, so it shows a few seconds after the start, and stays empty on a model that takes none.
- **Tree** shows the runners as branches of the orchestrator, with the file each one last read or wrote. `▸` unfolds a runner's files there.

### 🖱️ A runner's pane

- Click a runner to open it: beside the conversation in a wide terminal, above the list in a narrow one.
- It shows the runner's steps, its recent token burn and the files it read, edited, created and deleted, with lines added and removed.
- Click a changed file to see its lines, added in green and removed in red, updated while the runner works.
- Changes come from git, so they include those made by shell commands; reads are only those made with the `Read` tool.

### 🌿 Your code

- Each runner launched with `/runners` works in its own git worktree, starting from your **last commit**: uncommitted changes are not included.
- The mod never commits or merges anything into your branch. When a `/runners` runner ends, its worktree is kept if it has changes, and `status` shows its path; if it has none it is removed. Otherwise the mod removes a worktree only when you run `/runners clean`.
- ⚠️ If two runners change the same file, the panel and `status` warn you before you merge their work.
- Worktrees are created in `.claude/worktrees/`. Add that path to your `.gitignore`.

### 🧹 Cleaning worktrees

`/runners clean` looks at the worktrees in the repository's `.claude/worktrees/`, whoever made them, and lists each one with its branch and why it was removed or kept. There is no preview step: what meets every condition is removed at once. It needs git 2.31 or later; with an older one, everything is kept.

It removes a worktree, and then its local branch, only when **all** of this holds:

- Its real path is inside `.claude/worktrees/`, and it holds no other worktree.
- It has no changes, no untracked files and no submodules, and no file marked `assume-unchanged` or `skip-worktree`.
- It has no ignored files, except `node_modules/`, `__pycache__/` and `.DS_Store`, which **are deleted with it**. Git would delete any ignored file without a word, so a worktree with a `.env` or any other one stays.
- All its commits are in the main branch: the one `origin/HEAD` names, or else the only one of `main` and `master`; local or `origin`'s copy, as last fetched. A squash-merged or rebased branch does not count, so it stays.
- It is on a branch other than the main one, is not locked, this session is not in it, and no runner or subagent of this session is working in it.
- It has a commit of its own, or is more than **24 hours** old. A clean worktree with no commits may belong to another session that is just starting.

It never uses `--force` or `git branch -D`, and never touches remote branches, your main folder or other worktrees. If git fails or something cannot be told, the worktree stays. If `git branch -d` refuses the branch (it checks its upstream, or else the checked-out branch), the branch stays and you are told.

It cannot see another session or program working in a worktree that is not locked: close them first.

### 💰 Costs and limits

- **Costs** shows the session cost, the **token burn** of the last 5 minutes, and when each limit resets.
- The panel warns you when the current pace would use up a limit before it resets.
- These are Claude Code's estimates, not your bill, and limits appear only when Claude Code reports them.
- Runners use your account's tokens. Splitting the task takes one extra call to Sonnet, or two if the first split leaves work out.

### 🛑 Command brake

- Claude Code asks you first, and says which runner it is, when a runner wants to run a shell command that deletes files for good, discards git work, publishes, runs as administrator or acts on the system, even if you had allowed `Bash`.
- **It remembers three commands for the session**: once a `git push`, `gh pr create` or `gh pr edit` is allowed, and the line it is in runs without an error, commands like it do not ask again, for any runner. Each of the three is remembered on its own, and the question tells you when that is so.
  - "Allowed" means that Claude Code let that same command run after the brake's question. **It may not have been you**: a permission hook of yours, another mod or the program that hosts the session can answer too, and Claude Code does not tell the mod who did. Nor does it mean that the push worked: in `git push origin my-branch; echo $?` the line ends well even if the push fails.
  - A push must name its remote and its branch, such as `git push origin my-branch`, and go to the same remote. It always asks if it goes to `main`, `master` or the remote's main branch, if it forces, deletes, or sends tags or several branches, or if git's settings could take it elsewhere.
  - The mod reads the remote's main branch from your copy of the repository, without using the network. If git has no record of it there (`<remote>/HEAD`), the main branch is the remote's `main` or `master`, whichever of the two exists; pushes to `develop`, `development`, `dev`, `trunk`, `production`, `prod`, `release` or `staging` then ask too. With both, or neither, every push asks; `git remote set-head origin -a` settles it.
  - `gh pr create` and `gh pr edit` ask again with `--repo`, with the text in a file (`--body-file`) or in another repository.
  - **Everything else asks every time**: deleting, discarding, `sudo`, merging or closing a PR, releases, packages, databases, the cloud. So does a line with variables, `$(…)`, pipes, redirections or `cd`, with two exceptions: `$?` in an `echo`, and a long text written as `"$(cat <<'EOF' … EOF )"` for a PR's title or body or a commit's message. Such a text asks if it has a backslash, or a quote, backtick or parenthesis left open, such as the apostrophe in `don't`: the bash of macOS can run part of it.
  - Several commands in one line skip the question only if each one is remembered or harmless beside them (`echo`, `ls`, `pwd`, `true`, `git status`, `git add`, `git commit`). Allowing such a line is remembered only if it holds just one of the three.
  - **Not checked**: `GH_REPO`, `GH_HOST` or `GIT_*` variables set where you started Claude Code. They can change where a command goes, and the command does not show them.
  - It is forgotten when the session ends, with `/clear`, when another session is resumed and when the mod reloads. It is never saved. The mod still allows nothing itself: your own rules in Claude Code apply as always.
  - Turn it off with `brakeRemember`.
- Runners are asked to run simple commands, one per call, so that each question is about one thing.
- Folders a build makes again, such as `node_modules` or `dist`, do not ask.
- It catches what an agent plainly writes; **it is not a security barrier**, and a disguised command or a script file can get past it.
- Runners inherit your session's permissions.

## 🔒 What it runs and sends

The mod has no server, no telemetry and no network calls of its own. Everything goes through Claude Code, with your account.

| What | Details |
| --- | --- |
| 🖥️ **Programs** | Only `git`. To find your last commit and read what each runner changed: `status`, `ls-files`, `rev-parse`, `diff` and `grep`. For the command brake, where a push would go: `config`, `remote get-url`, `symbolic-ref` and `for-each-ref`, which only read. For `/runners clean` also `worktree list`, `symbolic-ref`, `rev-list` and `log`, and the only two that delete: `worktree remove` and `branch -d`. Claude Code creates each runner's worktree and removes it, at the mod's request, if it has no changes |
| 📁 **Files** | For `/runners clean`, it asks Claude Code where each worktree's path really leads. It reads no file's contents |
| 📤 **Sent to Claude to split the task** | Your task and the names of up to 400 files tracked by git, not their contents. With one runner there is no split and no such call |
| 🤖 **Given to each runner** | Its part, your whole task, the titles of the other parts, the rules for working in its worktree, to run simple commands one per call, and how to report progress. From there it works as any Claude Code subagent: what it reads goes to Claude |
| 🧰 **Tools** | It adds one, `progress`, which only the runners see and which only updates the panel. It calls two itself: `TaskStop` when you stop a runner, and `ListAgents` to read the name of your session |
| 👀 **Hooks on `Read`, `Edit` and `Write`** | They note which file a runner used, to show it in the panel. They change neither the call nor its result |
| 🛑 **Hook on `Bash` and `Monitor` permissions** | This is the command brake. It can only turn a runner's command into a question for you, or refuse it if the check itself fails; it never allows one. It also notes which of its questions ended in a command that ran, to remember it for the session. Besides the cases above, it asks about recursive permission changes, downloads piped into a shell, and commands that delete databases or cloud resources |
| 🤖 **Hooks on the system prompt and on subagent start** | In automatic mode they add the instruction to delegate. Each subagent Claude starts is also asked to report its progress; Claude Code says which folder it works in, and `git rev-parse` finds its commit |
| 🌿 **Hook on worktree creation** | It notes the worktree Claude Code makes for a subagent, to show its changes. It changes nothing |
| 🔄 **Hook on session start** | It brings back your language, view and mode, also after `/clear`. It sends no message |
| 💾 **Saved on your machine** | Your language, your view and your mode. It asks for no keys or passwords, and looks for none |

## ⚙️ Options

| Option | Default | What it does |
| --- | --- | --- |
| `maxRunners` | `10` | How many runners may work at once (1 to 32) |
| `brake` | on | Asks before a runner's dangerous commands |
| `brakeRemember` | on | Does not ask again in the session for a `git push`, `gh pr create` or `gh pr edit` like one already allowed. Off, it asks every time |

Texts are in English by default. Switch to Spanish in the panel or with `/runners lang es`; the choice is remembered.

## 💡 Good to know

- While a runner asks for permission, the panel's keys do not respond until you answer.
- In a short terminal (28 rows in our test), an open pane leaves no room for the list, and Claude Code hides it. At 44 rows both fit.
- Not yet tested in the desktop app.

## 🛠️ Development

```sh
claude --plugin-dir .        # try the mod in a session
claude plugin validate . --strict
claude plugin test .
```

## 🤝 Contributing

`main` is protected: every change goes through a pull request. Commits follow [Conventional Commits](https://www.conventionalcommits.org), in English.

## 📄 License

[MIT](LICENSE)

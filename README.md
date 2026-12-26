# orchestrator-runners

**English** · [Español](README.es.md)

A Claude Code mod that splits a task between several subagents ("runners"), launches them in parallel, and shows their tokens, time, estimated cost and files live.

![Launching three runners, opening one beside the list, and seeing the changes of one of its files](docs/demo-en.gif)

*A real session, sped up; the path and the limit percentages are sample values.*

## Install

In Claude Code:

```
/plugin install orchestrator-runners --marketplace emilioCode/orchestrator-runners
```

Tested with Claude Code 2.1.358 in a terminal. Runners need a git repository with at least one commit.

## Commands

| Command | What it does |
| --- | --- |
| `/runners 3 <task>` | Splits the task into up to 3 parts and launches one runner for each |
| `/runners status` | Shows status, model, tokens, time and estimated cost |
| `/runners panel` | Opens the costs pane |
| `/runners stop [id]` | Stops one runner, or all of them |
| `/runners bring <id>` | Brings an ended runner's changes into your folder, not committed |
| `/runners lang <en\|es>` | Changes the language |

## A runner's files

![A runner opened in its own pane, beside the list](docs/files-en.png)

Click a changed file to see its lines:

![The lines a runner added and removed in a file](docs/changes-en.png)

*The path and the limit percentages are sample values. In the pane, a file that another runner also changed shows in yellow.*

## How it works

- The main panel is always above the prompt, even before you launch anything. It sums up the runners, their tokens, time and cost, and your usage limits (5 hours and 7 days). `[-]` folds it.
- It lists up to five runners a page, fewer in a short terminal, with **Previous** and **Next** buttons (keys `p` and `n` while the panel has the focus). Failures of the latest launch come first, then the runners at work, then the ended ones. Blue is working, green is done and red is a failure.
- The **progress bar** counts steps, not time: each runner plans its own steps and reports each one it finishes, through a small tool hidden from your main conversation. A part that is one long file may fill its bar all at once, and a runner that reports nothing shows an empty bar until it ends. The reports use a few extra tokens.
- Each runner shows its model and effort (`low`, `med`, `high`, `xhigh`, `max`). The effort is the one its latest request carried, so it shows a few seconds after the start, and stays empty on a model that takes none.
- Click a runner to open it in a pane of its own: beside the conversation in a wide terminal, above the list in a narrow one. It shows its steps, its recent token burn and the files it read, edited, created and deleted, with lines added and removed. Click a changed file to see its lines, added in green and removed in red, updated while the runner works; `b` goes back and `x` closes the pane. Changes come from git, so they include those made by shell commands; reads are only those made with the `Read` tool.
- **Tree** (key `v`) shows the runners as branches of the orchestrator, with the file each one last read or wrote. `▸` unfolds a runner's files there. **List** goes back, and your choice is remembered.
- If two runners change the same file, the panel and `status` warn you before you merge their work.
- Each runner works in its own git worktree, starting from your **last commit**: uncommitted changes are not included.
- **Bring changes** (key `m`, in an ended runner's pane) copies its changes into your folder after you confirm. They stay uncommitted, so you review them with `git diff`. It brings all of them or none: if a file clashes with yours, nothing changes and the panel names the file. Files in `.gitignore` are left out.
- The mod never commits anything, and never touches your folder unless you bring changes. A worktree with changes is kept and `status` shows its path; one without changes is removed.
- Worktrees are created in `.claude/worktrees/`. Add that path to your `.gitignore`.
- **Costs** (key `c`) opens a pane with the session cost, the **token burn** of the last 5 minutes, and when each limit resets. The panel warns you when the current pace would use up a limit before it resets. These are Claude Code's estimates, not your bill, and limits appear only when Claude Code reports them.
- Texts are in English by default. Switch to Spanish with `EN | ES` in the panel or `/runners lang es`; the choice is remembered.
- Up to 10 runners work at once. Change it with the `maxRunners` option (1 to 32).
- **Command brake:** when a runner wants to run a shell command that deletes files for good, discards git work, publishes, runs as administrator or acts on the system, Claude Code asks you first and says which runner it is, even if you had allowed `Bash`. Folders a build makes again, such as `node_modules` or `dist`, do not ask. It catches what an agent plainly writes; it is not a security barrier, and a disguised command or a script file can get past it. Turn it off with the `brake` option.
- Runners inherit your session's permissions and use your account's tokens. Splitting the task takes one extra call to Sonnet, or two if the first split leaves work out.
- While a runner asks for permission, the panel's keys do not respond until you answer.
- In a short terminal (28 rows in our test), an open pane leaves no room for the list, and Claude Code hides it. At 44 rows both fit.
- Not yet tested in the desktop app.

## Development

```sh
claude --plugin-dir .        # try the mod in a session
claude plugin validate . --strict
claude plugin test .
```

## Contributing

`main` is protected: every change goes through a pull request. Commits follow [Conventional Commits](https://www.conventionalcommits.org), in English.

## License

[MIT](LICENSE)

# orchestrator-runners

**English** · [Español](README.es.md)

A Claude Code mod that splits a task between several subagents ("runners"), launches them in parallel, and shows their tokens, time, estimated cost and files live.

![Launching four runners, watching them in the panel, and opening the changes of one of their files](docs/demo-en.gif)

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
| `/runners panel` | Opens the live panel |
| `/runners stop [id]` | Stops one runner, or all of them |
| `/runners lang <en\|es>` | Changes the language |

## A runner's files

![A runner's file tree](docs/files-en.png)

Click a changed file to see its lines:

![The lines a runner added and removed in a file](docs/changes-en.png)

*The path is a sample. In the tree, a file that another runner also changed shows in yellow.*

## How it works

- While there are runners, a band above the prompt sums up their number, tokens, time and cost. The panel opens by itself when it fits beside the conversation.
- The panel lists five runners a page, with **Previous** and **Next** buttons (keys `p` and `n` while the panel has the focus). Failures of the latest launch come first, then the runners at work, then the ended ones. Blue is working, green is done and red is a failure; the small bars are each runner's recent pace.
- Click a runner to see the files it read, edited, created and deleted, with lines added and removed; `b` goes back. Click a changed file to see its lines, added in green and removed in red, updated while the runner works. Changes come from git, so they include those made by shell commands; reads are only those made with the `Read` tool.
- **Tree** (key `v`) shows the runners as branches of the orchestrator, with the file each one last read or wrote. Click a runner to unfold its files there, and a changed file to see its lines. **List** goes back, and your choice is remembered.
- If two runners change the same file, the panel and `status` warn you before you merge their work.
- Each runner works in its own git worktree, starting from your **last commit**: uncommitted changes are not included.
- The mod never commits or merges anything into your branch. A worktree with changes is kept and `status` shows its path; one without changes is removed.
- Worktrees are created in `.claude/worktrees/`. Add that path to your `.gitignore`.
- The panel also shows the **token burn** of the last 5 minutes, and the **session cost and limits** (5 hours and weekly), with a warning when the current pace would use up a limit before it resets. These are Claude Code's estimates, not your bill, and limits appear only when Claude Code reports them.
- Texts are in English by default. Switch to Spanish with `EN | ES` in the panel or `/runners lang es`; the choice is remembered.
- Up to 10 runners work at once. Change it with the `maxRunners` option (1 to 32).
- Runners inherit your session's permissions and use your account's tokens. Splitting the task takes one extra call to Sonnet, or two if the first split leaves work out.
- While a runner asks for permission, the panel's keys do not respond until you answer.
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

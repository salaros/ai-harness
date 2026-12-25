---
name: wsl-bash
description: "On Windows, run Linux command-line tools through WSL2 when the current shell lacks them: always when the shell is PowerShell or cmd.exe, and from Git Bash for the tools it does not ship (jq, rsync, make and the like). Use whenever a shell command on a Windows host needs curl, grep, sed, awk, jq, find, tar or another Unix tool, when the user mentions WSL, or when a task would otherwise reach for a PowerShell cmdlet such as Invoke-WebRequest. Not for macOS or Linux, where the tools are native."
---

# Linux tools through WSL2 on Windows

This applies on Windows only. On macOS and Linux the tools are native: run them directly and ignore this skill.

The aim is to use the Unix tool that fits the job (curl, grep, sed, awk, jq) rather than rewrite it in PowerShell cmdlets. Every crossing into WSL costs a path translation, so a tool the shell already has runs where it is.

## Pick the shell

1. **Find out which shell runs your commands.** Git Bash (MSYS2) answers `uname -s` with `MINGW64_NT-…` or `MSYS_NT-…`. PowerShell has `$PSVersionTable`. cmd.exe has neither.
2. **Git Bash** ships curl, grep, sed, awk, find, tar, gzip, diff, sha256sum and more: run those directly. Check a tool with `command -v <tool>`, and run only a missing one (jq, rsync, make and zip are common gaps) through WSL.
3. **PowerShell or cmd.exe**: run the Unix tool through WSL. Jobs that only Windows tools can do stay native (see Windows-only jobs).

## Running a command in WSL

```bash
wsl.exe -e bash -lc 'cd "$(wslpath "C:\\Users\\me\\project")" && jq ".name" package.json'
```

- `-l` starts a login shell, so PATH and installed tools resolve.
- Single quotes around the whole command stop the calling shell from expanding `$(…)`, so bash expands it inside WSL. Escape a single quote inside the command as `'\''`.
- `-d <Distro>` picks a distro; without it the default distro runs.
- For a longer script, write it to a file and run `wsl.exe -e bash -lc 'bash "$(wslpath "C:\\path\\to\\script.sh")"'`.
- The single-quoted form above works from Git Bash and from PowerShell 7.3 or later. cmd.exe treats single quotes as ordinary characters and Windows PowerShell 5.1 strips the inner double quotes, so from those two write the command to a script file and run it with `wsl.exe --cd "C:\path\to" -e bash -l script.sh`: `--cd` takes the Windows path itself, and nothing inside needs quoting.
- From Git Bash, prefix the call with `MSYS_NO_PATHCONV=1`. Without it, MSYS rewrites any argument that looks like a Unix path into a Windows path before `wsl.exe` sees it.

## Paths

Convert every Windows path with `wslpath` inside the WSL command, as `$(wslpath "C:\\Path\\To\\Folder")`, rather than writing `/mnt/c/…` by hand: `wslpath` gets drive letters, spaces and network shares right. Double the backslashes inside the double quotes, because bash reads `\\` as one backslash. `wslpath -w <linux path>` converts the other way, for a path you hand back to a Windows tool.

Keep heavy I/O on the WSL side (`~` in WSL) when you can: `/mnt/c` is slow for many small files.

## Tools

| Task | Unix tool | Instead of |
|------|-----------|------------|
| Fetch a URL | `curl -fsSL`, `wget` | `Invoke-WebRequest`, `Invoke-RestMethod`, PowerShell's `curl` alias |
| Find text | `grep -rn` | `Select-String`, `findstr` |
| Replace text | `sed -i 's/old/new/g'` | PowerShell `-replace` |
| Columns and fields | `awk`, `cut` | PowerShell object piping |
| JSON | `jq` | `ConvertFrom-Json` |
| List and find files | `ls`, `find` | `dir`, `Get-ChildItem` |
| Archives | `tar`, `zip`, `unzip`, `gzip` | `Compress-Archive`, `Expand-Archive` |
| Hashes | `sha256sum`, `md5sum` | `Get-FileHash` |
| Diff | `diff -u` | `Compare-Object`, `fc` |

## Gotchas

- Files written by Windows tools may end their lines in CRLF, which breaks scripts and configs read in WSL. Run `dos2unix` on the file, or `sed -i 's/\r$//'`.
- `wsl.exe -e` gives the command no terminal to answer prompts in, so pass non-interactive flags (`-y`, `--no-input`).

## When WSL or the tool is missing

Check WSL with `wsl.exe --status`: an error, or no default distro, means WSL is unavailable. Check a tool inside it with `wsl.exe -e bash -lc "command -v <tool>"`: no output means the distro lacks it too.

When the distro lacks the tool, tell the user it is in neither shell and offer to install it, naming the command for their distro (`wsl.exe -u root -e bash -c "apt-get update; apt-get install -y jq"` on Debian or Ubuntu; `-u root` needs no sudo password, a new distro's package lists are empty until the update, and the `;` lets the install run from the lists already there when the update fails). Installing changes their system, so run it only on their yes.

When WSL is unavailable, or the user declines the install, do the job with the Windows equivalent and say that you did: the one in the Tools table's right-hand column, or another you know when the tool has no row there (`Get-Content -Tail` for `tail`). A silent fallback hides that the commands now behave differently from what the user expects.

For `rsync -a` between local folders the equivalent is `robocopy <source> <destination> /E`. `/MIR` also deletes whatever the destination holds and the source lacks, so it stands in for `rsync -a --delete` only. From Git Bash, prefix the call with `MSYS_NO_PATHCONV=1`, or MSYS rewrites the switches into paths.

A tool with no Windows equivalent (`make`, for one) gets a question instead: say that it has none, and ask the user whether to run its steps by hand or to install it after all. When WSL itself is unavailable there is nothing to install into, so the second choice is to set WSL up first.

## Windows-only jobs

Registry edits (`reg`), services (`sc`, `Get-Service`), scheduled tasks (`schtasks`), MSI installs and COM or WMI queries need Windows tools, so use PowerShell for them. Process their output with the Unix tools as above, through a pipe or a temporary file.

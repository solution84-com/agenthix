---
title: A task's files
description: Find the files a task's runs wrote, upload files into its folder, open them, and link to them.
sidebar:
  order: 7
---

A task is where you asked for the work, so it is where its files are. A task has one place for its files, its own folder
on the Execution Site, where its runs work. On the task's page they are in its **Files** tab, beside **Activity**,
**Comments** and **Runs**. A task in **Your space** has no folder of its own, so it has no **Files** tab.

## The folder

The tab lists the folder, folder by folder, and its count says how many files and folders are at the top. Until something is
written, it says **The files this task's runs write in its own folder show here.** Select a file to open it in the full-screen
view, where it takes [comments](comments.md) like any file; see [Open and download files](open-and-download-files.md). When a run's
result names one of these files, for example `pages/work.md`, the name is a link that opens it.

If the machine that keeps them is off, the tab says **The site holding this task's files isn't answering.** Inside a folder,
**‹** and the folder's name goes back up, even when that folder can't be listed.

## Upload a file

Anyone who may work in the project can put a file into the folder, for the agent to use or for the team to keep with the task.

1. Select **Upload** in the **Files** tab, and choose one or more files, or drop files on the folder shown. Dropping on a
   folder in the list uploads into that folder.
2. Each file is checked and written on its own. A file can be up to **10 MB**, and a larger one is refused with a line saying
   the limit. One failing stops none of the others, and a failed one has **Try again** and **Remove**.
3. A name already taken is never replaced. The new file is numbered and the list says so, for example **Uploaded as report
   (2).pdf: the name was taken.**

Someone who may only read the folder has no **Upload**; dropping a file says why nothing was uploaded. The same **Upload** is in
**Files** and in a workspace.

## Link to a task's file

**Copy link** on a file opened from a task gives a link that opens the task with that file open over it, so you can send it
to someone in the project.

A file named in the task's text that isn't in its folder says so, for example **There's no file at report/q3.md in QR-1's
files.** When the project's **Files** has a file at that path, a button opens it.

To point an agent at a task or one of its files, write its reference in a message: `tasks/MOP-1` for the task and
`tasks/MOP-1/notes.md` for a file in its folder. Each becomes a small piece you can select. See
[Files in conversations](files-in-conversations.md#tasks-and-their-files).

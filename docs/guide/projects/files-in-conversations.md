---
title: Files in conversations
description: Add a photo or file to a message, put a file, a folder or a task into one, see the files agents mention as pieces you can select, and open them.
sidebar:
  order: 8
---

When a message names a file, a folder, a task or an attachment, it shows as a small piece, a **chip**, with an icon, a name
and what kind it is. Select it to open what it names. This page uses **HQ**, your organisation's home in Agenthix; see
[How Agenthix works](../getting-started/how-agenthix-works.md).

## Open what a chip names

- A **file** opens full screen, with **Close** to come back (see [Open and download files](open-and-download-files.md)).
  **Chat** in its bar shows the conversation beside it, so you can ask the agent about what you see.
- A **folder**, shown with a folder icon, opens **Files** at that folder.
- A **task** shows its number, title and status, and opens the task.
- A **file of a task**, from its folder, opens the same way.
- A piece for a file that isn't there is drawn faintly and struck through, saying **Not here any more**; one for a
  file you may not read says **Can't be found**, and never says whether the file exists. It keeps its name. Selecting it says where it was looked
  for, by the place: "There's no file at report/q3.md in Your space"; in a project, in that project's files.
- A piece for a file that is hard-linked to another (see [Open and download files](open-and-download-files.md#a-file-that-cant-be-opened-for-your-safety))
  looks as usual, and says why it can't be opened when you select it.

A file that has changed since the message was written carries **Changed since this message**: a message points at a file,
it doesn't keep a copy, so you always see the file as it is now.

A link to a file, copied with **Copy link** and pasted into a message, shows as the same chip.

## Add a photo or file

To show an agent what you mean, add a photo, a screenshot or a file to your message:

- Select **＋** in the message box, then **Photo or file**, and choose one or more. On a phone, **Take a photo** opens the
  camera.
- Or paste a screenshot into the message box, or drag a file onto it.

What you add shows in the message box above your words, a picture as a small thumbnail and any other file as a chip, each
with **✕** to take it out again. You can send it with no words. HQ takes **photos (PNG, JPEG, GIF or WebP), PDFs and
text files, up to 10 MB each**, and at most six in one message; anything else is refused when you add it, and it is
checked again on the server from what the file holds, not only its name.

When you send, each file becomes part of the conversation, kept by HQ with its messages exactly as you sent it. Your
message shows the thumbnails and chips; select one to open it full screen, where it takes [comments](comments.md). Nothing an
agent writes can change or remove it. You need to be able to write in the conversation, not in any project.

**Photos and files** in the conversation's **⋯** menu, with its count, lists every one added to it that you may see, newest first, with who
added it and when. Each has a **⋯** with **Open**, **Copy to…** and **Download**, and says it is deleted with the conversation:
a single photo or file has no delete of its own. Deleting the conversation removes them, and archiving keeps them. An
organisation's retention setting may clear them sooner, and the list then says **Removed under the organisation's retention
policy**.

### Keep a copy in a place

**Copy to…** makes a lasting copy in a place's **Files**, as an ordinary file the place owns from then on, in a folder you choose
(**Copy to Storefront…** when there is one place to offer). A name already there is never replaced; the copy is numbered. A photo or
file added in a project's part of a conversation can be copied only into that project; one added to the whole conversation, into any
place you may write in. Otherwise it says why, such as *This came from Payments; copy it there, or share it first*.

An agent that needs the file to do the work copies it into its own place, naming the folder, under the same rule. What it
reads without copying is the picture itself, for a model that can see, and the name of any other file.

### Which models see a picture

A model that can see images gets the picture itself; one that reads text only is told the picture's name, and the agent can copy
the file into its place to work on it. Only the newest four pictures go with a turn. Which models can is taken from the model list:

- When HQ knows the conversation's model reads text only, the message box says so as soon as you add a picture, such
  as *DeepSeek Pro can't see images. Writer will get the file, not what is in it.*, with a button to switch to a model
  that can. Sending anyway still gives the agent the file.
- When HQ doesn't know, as for a model on your own endpoint, the picture is sent. If the provider refuses it, the reply
  is asked for again without the picture, and a line under your message says the model couldn't see it.

## Put a file into your message

There are two ways. In both, the file appears **inside the message box** as a chip, one piece you delete with a single
Backspace, with your own words typed either side. What the agent receives is the file's path, such as
`files/reports/q3.pdf`.

**Mention.** Open the file, then select **⋯** and **Mention**. The chip goes in at the cursor.

**The @ picker.**

1. In the message box, type `@`. A list opens under the cursor with the files of the conversation's place, the most recently
   changed first, each with its folder beside it.
2. Keep typing to narrow it. It matches the file's name, names that start with what you typed first. If nothing matches, the list says
   **No files match** with what you typed.
3. Choose one with the arrow keys and **Enter**, or select it. It replaces the `@` and what you typed with the chip.
   **Escape** closes the list and leaves your text as it is.

A space ends the search and closes the list. To find a file whose name has a space in it, type the part before the space.

The picker lists the files of the conversation's own place, at most 20 at a time; a place whose machine isn't answering is
named at the foot as **isn't answering, so its files aren't listed.**, with **Try again**, and one whose machine answered
but couldn't search it as **could not be searched**, with why. To name a file of another place, open it there and
select **⋯** and **Mention**.

You can also type or paste a path such as `files/reports/q3.pdf`; it becomes a chip once it names a file.

## What agents write

Agents write a path from the place's root for something you can select: `files/…` for Files and `workspaces/<id>/…` for a workspace. An artefact has no path of its own; once copied, its folder is in Files. A path written relative to a folder isn't one you can select, so if an agent
lists files you can't open, ask it to "write the paths from files/". A path that ends with a slash, `files/reports/`, is a
folder.

### Tasks and their files

An agent names a task by its number and never writes an address, because it doesn't know HQ's. In a conversation, these
become chips:

| An agent writes | You get |
|---|---|
| `tasks/MOP-1` | The task, to open |
| `tasks/MOP-1/notes.md` | A file in the task's folder |

You can see only the tasks you could open anywhere in HQ. A task you can't see stays as plain text, without its title.
Which tasks an agent can read in a conversation follows your access to them.

## Images in a reply

An agent shows a picture by writing it into its reply, such as `![the Q3 chart](files/charts/q3.png)`, and the picture is
drawn in the reply, up to 480 pixels tall. Select it to open the file. A file of any other kind, written the same way,
shows as a card instead. See [Images in pages](images-in-pages.md).

import fs from 'node:fs/promises'

/** What was renamed into or out of a folder is on the disk once this resolves, and a power cut doesn't undo it. */
export async function keepOnDisk(folder: string): Promise<void> {
  const dir = await fs.open(folder)
  await dir.sync().finally(() => dir.close())
}

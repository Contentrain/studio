/**
 * What every content view does after a write lands: drop the client cache,
 * re-sync the brain and read the open model again.
 *
 * Without it a status change or an entry save left the list on the copy the
 * brain synced before the write: `queryContent` answers from the in-memory
 * store, which only a sync refills, and the open model was only re-read when
 * the tree key changed. `invalidate` clears both the store and the key, so the
 * sync goes out without one and the server answers with the full payload read
 * from a fresh tree, not an empty delta.
 */
export function useContentRefresh() {
  const brain = useContentBrain()
  const { refetchOpen, holdReadsFor } = useModelContent()

  async function refreshAfterWrite(workspaceId: string | undefined, projectId: string | undefined) {
    if (!workspaceId || !projectId) return
    // The user may leave the list and open the model again before the sync
    // answers; that read waits for this one instead of reading the old copy.
    const resync = (async () => {
      await brain.invalidate(projectId)
      await brain.sync(workspaceId, projectId)
    })()
    holdReadsFor(resync)
    await resync
    await refetchOpen(projectId)
  }

  return { refreshAfterWrite }
}

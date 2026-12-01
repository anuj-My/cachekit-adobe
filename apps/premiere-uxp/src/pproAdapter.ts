import {
  type CacheLocation,
  type IHostAdapter,
  type LayerKind,
  type PathEnv,
  premierePreviewLocations,
  sharedMediaCacheLocations,
} from "@cachekit/core";

declare const require: (name: string) => any;

/**
 * Premiere Pro (UXP) host adapter.
 *
 * Creating an adjustment layer or a graphic through the API is limited, so v1 uses
 * TEMPLATE ITEMS: the user creates one project item named exactly TEMPLATE_NAMES[kind]
 * (File > New > Adjustment Layer, or a saved graphic/MOGRT clip), and CacheKit places
 * copies of it at the playhead. Finding and removing layers matches clips by that name.
 *
 * SPIKE (Phase 0): every timeline call below is written against the Premiere UXP API as
 * documented, but has NOT been run in Premiere yet. Verify each one and adjust:
 *   SequenceEditor.getEditor, createOverwriteItemAction, createRemoveItemsAction,
 *   Sequence.getSelection / TrackItemSelection.addItem, project.lockedAccess / executeTransaction.
 */
export const TEMPLATE_NAMES: Record<LayerKind, string> = {
  adjustment: "CacheKit Adjustment",
  text: "CacheKit Text",
};

export function createPproAdapter(env: PathEnv): IHostAdapter {
  const ppro = require("premierepro");

  async function project() {
    const p = await ppro.Project.getActiveProject();
    if (!p) throw new Error("Open a project first.");
    return p;
  }

  async function sequence(p: any) {
    const s = await p.getActiveSequence();
    if (!s) throw new Error("Open a sequence first.");
    return s;
  }

  /** Depth-first search of the project panel for an item with this exact name. */
  async function findProjectItem(p: any, name: string): Promise<any | undefined> {
    const stack = [await p.getRootItem()];
    while (stack.length) {
      const folder = stack.pop();
      const items: any[] = (await folder.getItems?.()) ?? [];
      for (const item of items) {
        if (item.name === name) return item;
        const asFolder = ppro.FolderItem?.cast ? ppro.FolderItem.cast(item) : item;
        if (asFolder && typeof asFolder.getItems === "function") stack.push(asFolder);
      }
    }
    return undefined;
  }

  /** All clips on video tracks whose project item is the template for `kind`. */
  async function findClips(seq: any, kind: LayerKind): Promise<any[]> {
    const name = TEMPLATE_NAMES[kind];
    const out: any[] = [];
    const count: number = await seq.getVideoTrackCount();
    for (let i = 0; i < count; i++) {
      const track = await seq.getVideoTrack(i);
      const items: any[] = (await track.getTrackItems(ppro.Constants.TrackItemType.CLIP, false)) ?? [];
      for (const item of items) {
        const pi = await item.getProjectItem();
        if (pi?.name === name) out.push(item);
      }
    }
    return out;
  }

  /** Highest video track with nothing under the playhead. */
  async function freeTrackAt(seq: any, seconds: number): Promise<number> {
    const count: number = await seq.getVideoTrackCount();
    for (let i = count - 1; i >= 0; i--) {
      const track = await seq.getVideoTrack(i);
      const items: any[] = (await track.getTrackItems(ppro.Constants.TrackItemType.CLIP, false)) ?? [];
      let busy = false;
      for (const item of items) {
        const start = (await item.getStartTime()).seconds;
        const end = (await item.getEndTime()).seconds;
        if (seconds >= start && seconds < end) {
          busy = true;
          break;
        }
      }
      if (!busy) return i;
    }
    throw new Error("No free video track at the playhead. Add a video track and try again.");
  }

  async function placeTemplate(kind: LayerKind): Promise<void> {
    const p = await project();
    const seq = await sequence(p);
    const item = await findProjectItem(p, TEMPLATE_NAMES[kind]);
    if (!item) {
      throw new Error(
        kind === "adjustment"
          ? `Create an adjustment layer named "${TEMPLATE_NAMES.adjustment}" in the Project panel once (File > New > Adjustment Layer), then try again.`
          : `Add a text graphic to the Project panel and name it "${TEMPLATE_NAMES.text}", then try again.`,
      );
    }
    const pos = await seq.getPlayerPosition();
    const track = await freeTrackAt(seq, pos.seconds);
    const editor = ppro.SequenceEditor.getEditor(seq);
    await p.lockedAccess(() => {
      const action = editor.createOverwriteItemAction(item, pos, track, 0);
      p.executeTransaction((compound: any) => compound.addAction(action), `CacheKit: Add ${kind} layer`);
    });
  }

  return {
    host: "premiere",
    displayName: "Premiere Pro",
    canPurgeMemory: false,
    cacheHint: "Moved your Media Cache in Preferences > Media Cache? Add that folder below.",
    layersHint: `Uses template items from your Project panel: "${TEMPLATE_NAMES.adjustment}" and "${TEMPLATE_NAMES.text}". New layers go on the highest free video track at the playhead and use the template's length.`,

    async getCacheLocations(): Promise<CacheLocation[]> {
      const locs = sharedMediaCacheLocations(env);
      try {
        const p = await ppro.Project.getActiveProject();
        if (p?.path) locs.push(...premierePreviewLocations(p.path, env.platform));
      } catch {
        /* no project open */
      }
      return locs;
    },

    async purgeMemory() {
      /* Premiere exposes no RAM purge API */
    },

    async addAdjustmentLayer() {
      await placeTemplate("adjustment");
    },

    async addTextLayer() {
      await placeTemplate("text");
    },

    async countLayers(kind) {
      try {
        const p = await ppro.Project.getActiveProject();
        const seq = p && (await p.getActiveSequence());
        return seq ? (await findClips(seq, kind)).length : 0;
      } catch {
        return 0;
      }
    },

    async removeLayers(kind) {
      const p = await project();
      const seq = await sequence(p);
      const clips = await findClips(seq, kind);
      if (!clips.length) return { removed: 0, skipped: 0 };
      const selection = await seq.getSelection();
      for (const clip of clips) selection.addItem(clip, true);
      const editor = ppro.SequenceEditor.getEditor(seq);
      await p.lockedAccess(() => {
        const action = editor.createRemoveItemsAction(selection, false, ppro.Constants.MediaType.ANY);
        p.executeTransaction((compound: any) => compound.addAction(action), `CacheKit: Remove ${kind} layers`);
      });
      return { removed: clips.length, skipped: 0 };
    },
  };
}

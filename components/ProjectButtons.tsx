"use client";

import { useState } from "react";
import { importFile } from "@/lib/media";
import { openStudioProject, pickProjectFile, projectFileName, saveBlob, studioProjectBlob, type SavedStudio, type StudioKind } from "@/lib/projectFile";
import type { MediaItem, Project } from "@/lib/types";

interface Props {
  kind: StudioKind;
  project: Project;
  disabled?: boolean;
  /** Replace the page's project with an opened one. */
  onOpen: (state: SavedStudio, media: Record<string, MediaItem>) => void;
  onBusy: (b: { done: number; total: number } | null) => void;
  onErrors: (e: string[]) => void;
}

/** Save / Open buttons for a studio page's project (.c26 file with the original photos and clips). */
export function ProjectButtons({ kind, project, disabled, onOpen, onBusy, onErrors }: Props) {
  const [working, setWorking] = useState<"save" | "open" | null>(null);

  const save = async () => {
    setWorking("save");
    try {
      const { blob, copies } = await studioProjectBlob(kind, project);
      const ok = await saveBlob(blob, projectFileName(kind));
      onErrors(ok && copies
        ? [`Saved. ${copies} photo(s) were added before saving existed, so the copy shown here was saved for them (at preview size). Re-add the originals if you want full quality.`]
        : []);
    } catch (e) {
      onErrors([(e as Error).message]);
    } finally {
      setWorking(null);
    }
  };

  const open = async () => {
    const file = await pickProjectFile();
    if (!file) return;
    if (project.order.length && !window.confirm("Open this project? Your current one will be replaced (save it first if you want to keep it).")) return;
    setWorking("open");
    onErrors([]);
    try {
      const { state, media, errors } = await openStudioProject(file, kind, importFile, (done, total) => onBusy({ done, total }));
      onOpen(state, media);
      onErrors(errors);
    } catch (e) {
      onErrors([(e as Error).message]);
    } finally {
      onBusy(null);
      setWorking(null);
    }
  };

  return (
    <div className="project-btns">
      <button className="ghost" onClick={open} disabled={disabled || !!working} title="Open a saved project (.c26)">
        {working === "open" ? "Opening…" : "Open"}
      </button>
      <button className="ghost" onClick={save} disabled={disabled || !!working || !project.order.length} title="Save this project with its photos and clips">
        {working === "save" ? "Saving…" : "Save"}
      </button>
    </div>
  );
}

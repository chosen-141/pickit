import { createHash } from "node:crypto";
import { expandSelection } from "./library.js";
import { selectSteps, type Changes } from "./replay.js";

export type Saved = { name: string; ids: string[]; digest: string };
export function selectionStore(
  count: number,
  load: (i: number) => Changes,
  saved: Saved[],
) {
  function capture(name: string, ids: string[]) {
    if (typeof name !== "string" || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(name))
      throw Error(
        "Use 1–48 lowercase letters, digits, underscores or hyphens for a selection name.",
      );
    const steps = selectSteps(
      expandSelection(ids.join(","), count),
      count,
      load,
    );
    const hash = createHash("sha256");
    for (const { patch, id } of steps)
      hash.update(String(id) + ":" + patch.length + ":").update(patch);
    return {
      name,
      ids: steps.flatMap((s) => s.keys),
      digest: hash.digest("hex"),
    };
  }
  function resolve(ids: string[]) {
    return expandSelection(
      ids
        .flatMap((id) => {
          if (!id.startsWith("@")) return [id];
          const found = saved.find((item) => item.name === id.slice(1));
          if (!found)
            throw Error("Unknown selection " + id + ". Try pickit saved.");
          if (capture(found.name, found.ids).digest !== found.digest)
            throw Error(
              "Saved patches changed. Review the turn IDs and save a new selection.",
            );
          return found.ids;
        })
        .join(","),
      count,
    );
  }
  return { capture, resolve };
}

import { createHash } from "node:crypto";
import type { Session } from "./session.js";
import { ReplayConflict } from "./replay.js";
import { options } from "./options.js";

export class SplitConflict extends ReplayConflict {
  constructor(
    public column: number,
    branch: string,
    conflict: ReplayConflict,
  ) {
    super(
      branch + " · " + conflict.message,
      conflict.turn,
      conflict.paths,
      conflict.suggestion,
    );
  }
}
export type Destination = {
  branch: string;
  selection: string[];
  squash?: string;
};
export type SplitRequest = {
  destinations: Destination[];
  onto?: string;
  allowSensitive?: boolean;
  test?: string;
};

export function split(s: Session, req: SplitRequest, confirm?: string) {
  const { destinations, onto, allowSensitive, test } = req;
  if (
    !Array.isArray(destinations) ||
    destinations.length < 2 ||
    destinations.length > 24
  )
    throw Error("Choose 2–24 branches for a split.");
  const names: string[] = [];
  const plans = destinations.map((dest, index) => {
    if (
      !dest ||
      typeof dest.branch !== "string" ||
      !dest.branch.trim() ||
      !Array.isArray(dest.selection) ||
      !dest.selection.length ||
      (dest.squash !== undefined &&
        (typeof dest.squash !== "string" || !dest.squash.trim()))
    )
      throw Error(
        "Enter a branch name and select changes for row " + (index + 1) + ".",
      );
    const { branch, selection, squash } = dest;
    const name = branch.toLowerCase();
    if (
      names.some(
        (n) =>
          name === n || name.startsWith(n + "/") || n.startsWith(name + "/"),
      )
    )
      throw Error(
        "Choose distinct branch names without nested conflicts. Check " +
          branch +
          ".",
      );
    names.push(name);
    try {
      return s.prepare({
        action: "extract",
        branch,
        selection,
        squash,
        onto,
        allowSensitive,
      });
    } catch (e) {
      if (e instanceof ReplayConflict)
        throw new SplitConflict(index, branch, e);
      throw Error(
        branch + " · " + (e instanceof Error ? e.message : String(e)),
      );
    }
  });
  const base = plans[0].output.base;
  if (plans.some((p) => p.output.base !== base))
    throw Error("The starting commit moved. Preview again.");
  const token = createHash("sha256")
    .update(JSON.stringify([plans.map((p) => p.output.token), test]))
    .digest("hex");
  const byId = new Map<string, string[]>();
  const branches = plans.map(({ ids, output }) => {
    for (const id of ids) {
      const group = byId.get(id) ?? [];
      group.push(output.branch!);
      byId.set(id, group);
    }
    const { branch, stat, net, diff, commits, merged, files } = output;
    return {
      branch: branch!,
      ids,
      stat,
      net,
      diff,
      commits,
      merged,
      files,
      base,
      tip: undefined as string | undefined,
    };
  });
  const shared = [...byId]
    .filter(([, names]) => names.length > 1)
    .map(([id, names]) => ({ id, branches: names }));
  if (confirm !== undefined) {
    if (confirm !== "cli" && confirm !== token)
      throw Error("Preview changed. Review all branches again.");
    const tips = plans.map(({ planned }, i) => {
      const head = s.buildHead(base, planned);
      const branch = branches[i].branch;
      if (test) {
        try {
          s.test(head, test);
        } catch (e) {
          throw Error(
            branch + " · " + (e instanceof Error ? e.message : String(e)),
          );
        }
      }
      branches[i].tip = head;
      return { branch, head };
    });
    s.publish(tips, base, onto);
  }
  return { branches, shared, base, token, applied: confirm !== undefined };
}

export function splitOptions(args: string[]) {
  const destinations: Destination[] = [];
  const flags: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("-")) {
      if (
        ![
          "--onto",
          "--expect",
          "--test",
          "--allow-sensitive",
          "--json",
          "--apply",
        ].includes(arg)
      )
        throw Error("Unknown split option " + arg);
      flags.push(arg);
      if (["--onto", "--expect", "--test"].includes(arg) && i + 1 < args.length)
        flags.push(args[++i]);
    } else {
      const idx = arg.indexOf("=");
      if (idx < 1 || idx === arg.length - 1)
        throw Error(
          "Use branch=selection, e.g. feature/search=1,3 feature/keys=2",
        );
      destinations.push({
        branch: arg.slice(0, idx),
        selection: arg.slice(idx + 1).split(","),
      });
    }
  }
  const { req, apply, json, expect } = options("extract", flags);
  const { onto, test, allowSensitive } = req;
  return {
    request: { destinations, onto, test, allowSensitive },
    apply,
    json,
    expect,
  };
}

import type { Request } from "./session.js";
export function options(action: Request["action"], args: string[]) {
  const req: Request = { action, selection: [] };
  const seen = new Set<string>();
  let expect: string | undefined, output: string | undefined;
  let apply = false,
    json = false;
  for (let i = 0; i < args.length; i++) {
    const opt = args[i];
    if (!opt.startsWith("-")) {
      if (req.selection.length)
        throw Error("Use commas between IDs, e.g. 1,3-5.");
      req.selection = opt.split(",");
      continue;
    }
    if (seen.has(opt)) throw Error("Duplicate option " + opt);
    seen.add(opt);
    const value = () => {
      const v = args[++i];
      if (!v?.trim() || v.startsWith("--"))
        throw Error("Missing value for " + opt);
      return v;
    };
    switch (opt) {
      case "--output":
        if (action !== "export") throw Error("--output requires export");
        output = value();
        break;
      case "--onto":
        req.onto = value();
        break;
      case "--expect":
        expect = value();
        if (!/^[a-f0-9]{64}$/.test(expect))
          throw Error("Invalid preview token.");
        break;
      case "--branch":
        req.branch = value();
        break;
      case "--test":
        req.test = value();
        break;
      case "--squash":
        req.squash = value();
        break;
      case "--allow-sensitive":
        req.allowSensitive = true;
        break;
      case "--apply":
        apply = true;
        break;
      case "--json":
        json = true;
        break;
      default:
        throw Error("Unknown option " + opt + ". See pickit help.");
    }
  }
  if (action === "export" && (apply || json))
    throw Error("Export writes a raw patch to stdout. Redirect it to a file.");
  if (req.branch && !["commit", "extract"].includes(action))
    throw Error("--branch requires extraction");
  if (json && req.test) throw Error("Run shell tests without --json.");
  if (expect && !apply) throw Error("--expect requires --apply");
  if (action === "check" && apply) throw Error("Check never applies changes.");
  return { req, apply, json, expect, output };
}

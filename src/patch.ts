// Split on ASCII boundaries only. Never round-trip file bytes through UTF-8 for replay.
export function files(patch: Buffer, id: number) {
  if (!patch.length) return [];
  return patch
    .toString("latin1")
    .split(/(?=^diff --git )/m)
    .map((raw, i) => {
      const parts = raw.split(/(?=^@@ )/m),
        header = parts.shift()!;
      const atomic =
        !parts.length ||
        /^(new file|deleted file|old mode|new mode|GIT binary patch)/m.test(
          header,
        );
      const path =
        header.match(/^\+\+\+ (.+)$/m)?.[1] ||
        header.match(/^diff --git (.+?) "?b\//)?.[1] ||
        "file";
      const label =
        path === "/dev/null" ? header.match(/^--- (.+)$/m)?.[1] || path : path;
      const title = Buffer.from(label, "latin1")
        .toString()
        .replace(/^"?[ab]\//, "")
        .replace(/["\t]+$/, "");
      return {
        title,
        status: header.includes("new file mode")
          ? "Added"
          : header.includes("deleted file mode")
            ? "Deleted"
            : "Modified",
        hunks: (atomic ? [raw] : parts).map((body, j) => ({
          key: [id, i + 1, j + 1].join("."),
          bytes: Buffer.from(atomic ? body : header + body, "latin1"),
          text: header.includes("GIT binary patch")
            ? "Binary file"
            : Buffer.from(
                atomic ? parts.join("") || header : body,
                "latin1",
              ).toString(),
        })),
      };
    });
}

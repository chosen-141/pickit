import type { Session } from "./session.js";
import { point } from "./snapshots.js";

type Outcome = "pass" | "fail" | "skip";
type Step = { point: string; code: number; outcome: Outcome; reused: boolean };
export type TraceReport = {
  date: string;
  from: number;
  through: number;
  steps: Step[];
};

function follows(previous: string, next: string) {
  if (previous.startsWith("before:")) return previous.slice(7) === next;
  const id = previous === "base" ? 1 : Number(previous) + 1;
  return next === String(id) || next === "before:" + id;
}
export function validReport(value: TraceReport, count: number) {
  return (
    value &&
    typeof value.date === "string" &&
    Number.isFinite(Date.parse(value.date)) &&
    Number.isInteger(value.from) &&
    value.from >= 1 &&
    Number.isInteger(value.through) &&
    value.through >= value.from &&
    value.through <= count &&
    Array.isArray(value.steps) &&
    value.steps.length >= 2 &&
    value.steps[0]?.point ===
      (value.from === 1 ? "base" : "before:" + value.from) &&
    value.steps.at(-1)?.point === String(value.through) &&
    value.steps.every(
      (step, i) =>
        typeof step?.point === "string" &&
        (i === 0 || follows(value.steps[i - 1].point, step.point)) &&
        Number.isInteger(step.code) &&
        step.outcome ===
          (step.code === 0 ? "pass" : step.code === 125 ? "skip" : "fail") &&
        typeof step.reused === "boolean",
    )
  );
}

export function trace(
  s: Session,
  command: string,
  from = 1,
  through = s.state.turns.length,
  report?: (step: Step) => void,
  verbose = false,
): TraceReport {
  if (s.state.active) throw Error("Finish recording before running a trace.");
  if (!command?.trim()) throw Error('Use pickit trace --test "npm test".');
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(through) ||
    from < 1 ||
    from > through ||
    through > s.state.turns.length
  )
    throw Error("Choose a nonempty range of recorded turns.");
  const steps: Step[] = [];
  let previous = "";
  function check(id: string, tree: string) {
    const reused = previous === tree;
    let code: number;
    if (reused) code = steps[steps.length - 1].code;
    else {
      const head = s.cmd(
        "-c",
        "user.name=Pickit",
        "-c",
        "user.email=trace@example.invalid",
        "commit-tree",
        tree,
        "-p",
        s.state.base,
        "-m",
        "Pickit snapshot",
      );
      if (verbose) console.log("Testing snapshot", id);
      code = s.runCheck(head, command, !verbose);
      if ([126, 127, 9009].includes(code))
        throw Error(
          "Could not run the test command at " +
            id +
            ". Check the executable and dependencies.",
        );
    }
    const step: Step = {
      point: id,
      reused,
      code,
      outcome: code === 0 ? "pass" : code === 125 ? "skip" : "fail",
    };
    steps.push(step);
    report?.(step);
    previous = tree;
  }
  if (from === 1) check("base", point(s, "base"));
  for (let i = from; i <= through; i++) {
    const turn = s.state.turns[i - 1];
    // Never charge intervening work to the next recorded prompt.
    if (previous !== turn.before) check("before:" + i, turn.before);
    check(String(i), turn.after);
  }
  return { date: new Date().toISOString(), from, through, steps };
}

export function traceCli(
  locked: <T>(fn: (s: Session) => T) => T,
  args: string[],
) {
  if (args.length === 1 && args[0] === "--clear") {
    locked((s) => {
      delete s.state.trace;
      s.save();
    });
    return console.log("Removed the last trace report.");
  }
  if (!args.length || (args.length === 1 && args[0] === "--json")) {
    const report = locked((s) => s.state.trace);
    if (!report)
      throw Error('No saved trace. Run pickit trace --test "npm test" first.');
    if (args.length) return console.log(JSON.stringify(report));
    console.log("Last trace", report.date);
    report.steps.forEach(printStep);
    return summarize(report);
  }
  const seen = new Set<string>();
  let command = "",
    from = 1,
    to: number | undefined;
  for (let i = 0; i < args.length; i++) {
    const option = args[i];
    if (
      seen.has(option) ||
      !["--test", "--from", "--to", "--json", "--verbose"].includes(option)
    )
      throw Error(
        "Use pickit trace --test COMMAND [--from N] [--to N] [--json | --verbose]",
      );
    seen.add(option);
    if (option === "--json" || option === "--verbose") continue;
    const value = args[++i];
    if (!value || value.startsWith("--"))
      throw Error("Missing value for " + option);
    if (option === "--test") command = value;
    else if (option === "--from") from = Number(value);
    else to = Number(value);
  }
  const json = seen.has("--json");
  const verbose = seen.has("--verbose");
  if (verbose && json) throw Error("Choose either --json or --verbose.");
  const original = locked((s) => s);
  // Commands may be long-running. Do not hold the recorder lock while they run.
  const result = trace(
    original,
    command,
    from,
    to,
    json ? undefined : printStep,
    verbose,
  );
  locked((s) => {
    if (
      s.name !== original.name ||
      s.state.base !== original.state.base ||
      JSON.stringify(s.state.turns) !== JSON.stringify(original.state.turns)
    )
      throw Error("The timeline changed during testing. Run trace again.");
    s.state.trace = result;
    s.save();
  });
  if (json) return console.log(JSON.stringify(result));
  summarize(result);
  console.log("Saved the report locally. Open Compare in the dashboard.");
}

function printStep(step: Step) {
  const detail = step.reused
    ? " (unchanged)"
    : step.code
      ? " (exit " + step.code + ")"
      : "";
  console.log(step.outcome.toUpperCase().padEnd(5), step.point + detail);
}

function summarize(result: TraceReport) {
  const fail = result.steps.findIndex((step) => step.outcome === "fail");
  if (fail === -1)
    console.log(
      result.steps.some((s) => s.outcome === "skip")
        ? "No failure observed among tested snapshots. Some were skipped."
        : "All tested snapshots passed.",
    );
  else if (!fail) console.log("Already failing at the starting snapshot.");
  else {
    const prev = result.steps[fail - 1],
      bad = result.steps[fail];
    console.log(
      "First observed failure at " +
        bad.point +
        (bad.point.startsWith("before:") ? " (outside recording)." : "."),
    );
    if (prev.outcome === "skip")
      console.log(
        "Previous snapshot skipped. The exact transition is unknown.",
      );
    console.log("Inspect with pickit compare " + prev.point + " " + bad.point);
  }
}

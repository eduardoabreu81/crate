// A quick static look at what an extension's code can do. It reports facts, not a
// verdict: plenty of good extensions use the network or spawn tools.
import type { ZipEntry } from "./zip.js";

export interface ScanFinding { label: string; detail: string }

const CHECKS: [RegExp, string, string][] = [
  [/\bchild_process\b|\bexecSync?\(|\bspawn(Sync)?\(/, "Runs other programs", "uses child_process (exec/spawn)"],
  [/\bfetch\(|\bhttps?\.(get|request)\(|\bWebSocket\b|\bXMLHttpRequest\b/, "Uses the internet", "makes network requests"],
  [/\b(writeFile|appendFile|mkdir|rmSync|rm\(|unlink|rename|copyFile)(Sync)?\(/, "Writes files", "creates, changes or deletes files"],
  [/\beval\(|new Function\(/, "Generates code at runtime", "uses eval or new Function"],
  [/process\.env\b/, "Reads environment variables", "reads process.env"],
];

export function scan(entries: ZipEntry[], entryPath: string): ScanFinding[] {
  const found: ScanFinding[] = [];
  const code = entries
    .filter((e) => /\.(c|m)?js$/.test(e.name))
    .map((e) => e.data.toString("utf8"))
    .join("\n");
  if (!entries.some((e) => e.name === entryPath)) found.push({ label: "Entry file missing", detail: `manifest points to ${entryPath}, which is not in the package` });
  for (const [re, label, detail] of CHECKS) if (re.test(code)) found.push({ label, detail });
  const natives = entries.filter((e) => e.name.endsWith(".node") || e.name.endsWith(".exe") || e.name.endsWith(".dll"));
  if (natives.length) found.push({ label: "Contains native binaries", detail: natives.map((e) => e.name).join(", ") });
  return found;
}

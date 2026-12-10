// Native Windows message boxes through PowerShell (ships with every Windows).
// Text travels in environment variables, never inside the script, so nothing in an
// extension's name or description can inject commands.
import { spawnSync } from "node:child_process";

type Kind = "info" | "warning" | "error" | "question";

function box(title: string, text: string, kind: Kind, buttons: "OK" | "YesNo"): string {
  const icon = { info: "Information", warning: "Warning", error: "Error", question: "Question" }[kind];
  const script =
    "Add-Type -AssemblyName System.Windows.Forms;" +
    "$r = [System.Windows.Forms.MessageBox]::Show($env:CRATE_TEXT, $env:CRATE_TITLE," +
    ` [System.Windows.Forms.MessageBoxButtons]::${buttons}, [System.Windows.Forms.MessageBoxIcon]::${icon},` +
    // DefaultDesktopOnly keeps the box on top of Live's own windows.
    " [System.Windows.Forms.MessageBoxDefaultButton]::Button1, [System.Windows.Forms.MessageBoxOptions]::DefaultDesktopOnly);" +
    "Write-Output $r";
  const res = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, CRATE_TEXT: text, CRATE_TITLE: title },
    encoding: "utf8",
    windowsHide: true,
  });
  return (res.stdout ?? "").trim();
}

export const info = (title: string, text: string) => void box(title, text, "info", "OK");
export const warn = (title: string, text: string) => void box(title, text, "warning", "OK");
export const fail = (title: string, text: string) => void box(title, text, "error", "OK");
export const confirm = (title: string, text: string) => box(title, text, "question", "YesNo") === "Yes";

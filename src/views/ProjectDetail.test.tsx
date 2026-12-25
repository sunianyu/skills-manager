// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mount, cleanup } from "../test-utils/mount";
import type { ManagedSkill, Preset, ProjectAgentTarget, ProjectInstructionFile } from "../lib/tauri";
import { ProjectDetail } from "./ProjectDetail";

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
const route = vi.hoisted(() => ({ id: "one" }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn(), useParams: () => route }));
vi.mock("../context/AppContext", () => ({ useApp: () => app, useOptionalApp: () => app }));

const skill = {
  id: "docx", name: "docx", description: null, source_type: "local", source_ref: null,
  central_path: "/fixture/docx", status: "ok", targets: [], preset_ids: ["docs"], tags: [], note: "",
} as unknown as ManagedSkill;
const app = {
  projects: ["one", "two"].map((id) => ({ id, name: id, path: `/fixture/${id}`, workspace_type: "project" })),
  presets: [{ id: "docs", name: "Docs", description: null, icon: null, skill_count: 1 } as Preset],
  managedSkills: [skill], tools: [], refreshProjects: vi.fn(), refreshManagedSkills: vi.fn(), openSkillDetailById: vi.fn(),
};
const targets: ProjectAgentTarget[] = [
  ["claude_code", true], ["codex", true], ["cursor", true], ["amp", false],
].map(([key, enabled]) => ({ key: `${key}`, display_name: `${key}`, enabled: !!enabled, installed: true, is_custom: false }));

beforeEach(() => {
  route.id = "one";
  mocks.invoke.mockReset().mockImplementation(async (cmd: string) =>
    cmd === "get_project_agent_targets" ? targets : cmd === "get_settings" ? null : []);
});
afterEach(cleanup);

async function open() {
  const node = mount(<ProjectDetail />);
  await act(async () => {});
  return node;
}
const button = (node: HTMLElement, name: string) =>
  Array.from(node.querySelectorAll("button")).find((b) => b.textContent === name)!;
async function press(node: HTMLElement, name: string) {
  await act(async () => { button(node, name).click(); });
  await act(async () => {});
}
/** The agents the last applied preset was sent to. */
const sentTo = () =>
  mocks.invoke.mock.calls.filter(([cmd]) => cmd === "add_preset_to_project").at(-1)?.[1].agents;

it("applies a preset to every agent in use, or only to those picked", async () => {
  const node = await open();
  expect(button(node, "amp")).toBeUndefined();
  await press(node, "Docs");
  expect(sentTo()).toEqual(["claude_code", "codex", "cursor"]);

  await press(node, "codex");
  await press(node, "Docs");
  expect(sentTo()).toEqual(["codex"]);
  await press(node, "cursor");
  await press(node, "Docs");
  expect(sentTo()).toEqual(["codex", "cursor"]);

  await press(node, "globalWorkspace.allAgents");
  await press(node, "Docs");
  expect(sentTo()).toEqual(["claude_code", "codex", "cursor"]);
});

it("does not carry the picked agents over to another project", async () => {
  const node = await open();
  await press(node, "codex");
  route.id = "two";
  await open();
  await press(node, "Docs");
  expect(sentTo()).toEqual(["claude_code", "codex", "cursor"]);
});

it("does not widen to the other agents when the picked one is turned off", async () => {
  const node = await open();
  await press(node, "codex");
  mocks.invoke.mockImplementation(async (cmd: string) =>
    cmd === "get_project_agent_targets"
      ? targets.map((target) => target.key === "codex" ? { ...target, enabled: false } : target)
      : cmd === "get_settings" ? null : []);
  for (const id of ["two", "one"]) { // away and back, which asks for the agents again
    route.id = id;
    await open();
  }
  expect(button(node, "codex")).toBeUndefined();
  expect(button(node, "Docs")).toBeUndefined();
  await press(node, "globalWorkspace.allAgents");
  await press(node, "Docs");
  expect(sentTo()).toEqual(["claude_code", "cursor"]);
});

const instructionFiles: ProjectInstructionFile[] = [
  {
    path: "/fixture/one/AGENTS.md",
    rel_path: "AGENTS.md",
    name: "AGENTS.md",
    scope: "root",
    agent: "",
    agent_display_name: "",
    size: 12,
    modified_at: 1700000000000,
  },
  {
    path: "/fixture/one/.claude/CLAUDE.md",
    rel_path: ".claude/CLAUDE.md",
    name: "CLAUDE.md",
    scope: "agent",
    agent: "claude_code",
    agent_display_name: "Claude Code",
    size: 2048,
    modified_at: 1700000000000,
  },
];

it("shows the project's instruction files and opens one read-only", async () => {
  mocks.invoke.mockImplementation(async (cmd: string) => {
    if (cmd === "get_project_agent_targets") return targets;
    if (cmd === "get_settings") return null;
    if (cmd === "get_project_instruction_files") return instructionFiles;
    if (cmd === "get_project_instruction_document") {
      return {
        name: "AGENTS.md",
        rel_path: "AGENTS.md",
        path: "/fixture/one/AGENTS.md",
        content: "# House rules",
      };
    }
    return [];
  });
  const node = await open();
  expect(node.textContent).toContain("project.instructions.title");
  expect(node.textContent).toContain(".claude/CLAUDE.md");
  expect(node.textContent).toContain("Claude Code");
  expect(node.textContent).toContain("project.instructions.scopeRoot");
  expect(node.textContent).toContain("2.0 KB");

  const row = Array.from(node.querySelectorAll("button")).find((b) =>
    b.textContent?.includes("AGENTS.md")
  )!;
  await act(async () => {
    row.click();
  });
  await act(async () => {});
  expect(mocks.invoke).toHaveBeenCalledWith("get_project_instruction_document", {
    projectId: "one",
    relPath: "AGENTS.md",
  });
  expect(document.body.textContent).toContain("House rules");

  // Opening an instruction file only reads it.
  const writes = mocks.invoke.mock.calls
    .map(([cmd]) => cmd as string)
    .filter((cmd) =>
      [
        "toggle_project_skill",
        "delete_project_skill",
        "export_skill_to_project",
        "update_project_skill_from_center",
        "update_project_skill_to_center",
      ].includes(cmd)
    );
  expect(writes).toEqual([]);
});

it("leaves the instruction block out when the project has none", async () => {
  const node = await open();
  expect(node.textContent).not.toContain("project.instructions.title");
});

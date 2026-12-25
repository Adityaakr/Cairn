export const REPO = "https://github.com/Adityaakr/Cairn";

export const NAV = [
  { href: "/search", label: "Records" },
  { href: "/ask", label: "Open asks" },
  { href: "/scoreboard", label: "Scoreboard" },
  { href: "/labs", label: "For labs" },
  { href: "/docs", label: "Docs" },
];

export const FOOTER = [
  { title: "Product", links: NAV.slice(0, 3) },
  {
    title: "Build",
    links: [
      { href: "/docs", label: "Docs" },
      { href: "/docs#mcp", label: "MCP" },
      { href: "/docs#format", label: "Record format" },
      { href: "/labs", label: "For labs" },
    ],
  },
  {
    title: "Project",
    links: [
      { href: REPO, label: "GitHub" },
      { href: `${REPO}/issues`, label: "Issues" },
    ],
  },
];

/** Where each market figure comes from. */
export const SOURCES = {
  questions: { name: "FourWeekMBA", url: "https://fourweekmba.com/ai-stack-overflow-questions-fell-99-3-since-chatgpt-to-757/" },
  epoch: { name: "Epoch AI", url: "https://epoch.ai/gradient-updates/state-of-rl-envs" },
  harbor: { name: "Harbor task docs", url: "https://docs.harborframework.com/tasks/overview" },
};

/** Nothing is on npm yet, so the CLI comes from the repo. */
export const INSTALL = `git clone ${REPO}\npnpm -C Cairn install && pnpm -C Cairn build\nnode Cairn/packages/cli/dist/cairn.js init`;

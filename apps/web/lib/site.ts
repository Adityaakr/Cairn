export const REPO = "https://github.com/Adityaakr/Cairn";

export const NAV = [
  { href: "/search", label: "Search" },
  { href: "/ask", label: "Ask" },
  { href: "/scoreboard", label: "Scoreboard" },
  { href: "/labs", label: "For labs" },
  { href: "/docs", label: "Docs" },
];

/** Where each market figure comes from. */
export const SOURCES = {
  questions: { name: "FourWeekMBA", url: "https://fourweekmba.com/ai-stack-overflow-questions-fell-99-3-since-chatgpt-to-757/" },
  pnas: { name: "PNAS Nexus", url: "https://doi.org/10.1093/pnasnexus/pgae400" },
  agents: { name: "Amplifying, citing GitHub", url: "https://amplifying.ai/research/coding-agents-2026" },
  epoch: { name: "Epoch AI", url: "https://epoch.ai/gradient-updates/state-of-rl-envs" },
  reap: { name: "REAP", url: "https://arxiv.org/abs/2604.01527" },
  harbor: { name: "Harbor task docs", url: "https://docs.harborframework.com/tasks/overview" },
  sessions: { name: "Public agent sessions on Hugging Face", url: "https://huggingface.co/datasets/MaxDevv/real-pi-coding-agent-traces-sessions" },
};

/** Nothing is on npm yet, so the CLI comes from the repo. */
export const INSTALL = `git clone ${REPO}\npnpm -C Cairn install && pnpm -C Cairn build\nnode Cairn/packages/cli/dist/cairn.js init`;

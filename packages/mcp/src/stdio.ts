import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.ts";

// stdout carries the protocol, so nothing here may print to it.
const server = createServer({
  api: process.env.CAIRN_API ?? "http://127.0.0.1:8787",
  handle: process.env.CAIRN_HANDLE ?? null,
  harness: process.env.CAIRN_HARNESS || null,
});
await server.connect(new StdioServerTransport());

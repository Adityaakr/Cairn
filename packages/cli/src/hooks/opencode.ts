import { observe, offerLine, type Meter } from '../core/detector.js';
import { Store } from '../core/store.js';

/** The parts of opencode's plugin API that Cairn uses. */
interface PluginInput {
  directory: string;
  client: {
    session: { messages(options: { path: { id: string } }): Promise<{ data?: SessionMessage[] }> };
    tui: { showToast(options: { body: { title?: string; message: string; variant: 'success'; duration?: number } }): Promise<unknown> };
  };
}
interface SessionMessage {
  info: {
    role: 'user' | 'assistant';
    time: { created: number };
    cost?: number;
    tokens?: { input: number; output: number; reasoning: number; cache: { read: number; write: number } };
  };
  parts: { type: string; synthetic?: boolean; state?: { time?: { start: number } } }[];
}

function sessionMeter(client: PluginInput['client'], session: string): Meter {
  return {
    mark: () => null,
    since: async (_mark, from) => {
      const start = Date.parse(from);
      const { data = [] } = await client.session.messages({ path: { id: session } });
      let tools = 0;
      let nudges = 0;
      let dollars = 0;
      let tokens = 0;
      for (const { info, parts } of data) {
        if (info.role === 'user') {
          if (info.time.created > start && parts.some((p) => p.type === 'text' && !p.synthetic)) nudges++;
          continue;
        }
        tools += parts.filter((p) => p.type === 'tool' && (p.state?.time?.start ?? 0) > start).length;
        if (info.time.created <= start) continue;
        dollars += info.cost ?? 0;
        const t = info.tokens;
        if (t) tokens += t.input + t.output + t.reasoning + t.cache.read + t.cache.write;
      }
      // Subscriptions and local models report a cost of 0, which is not a price.
      return { tool_calls: tools, nudges, dollars: dollars > 0 ? Math.round(dollars * 10_000) / 10_000 : null, tokens };
    },
  };
}

export const Cairn = async ({ client, directory }: PluginInput) => {
  const store = new Store();
  /** opencode awaits plugins, so checks are noted one at a time and in order. */
  let queue: Promise<unknown> = Promise.resolve();

  const note = async (
    input: { tool: string; sessionID: string; args?: { command?: string; workdir?: string } },
    output: { output?: string; metadata?: { exit?: number | null; output?: string } },
  ) => {
    try {
      const exit = output.metadata?.exit;
      if (typeof exit !== 'number' || !input.args?.command) return;
      if (process.env.CAIRN_DISABLE === '1' || store.config().paused) return;
      const transitions = await observe(
        store,
        {
          harness: 'opencode',
          session: input.sessionID,
          cwd: input.args.workdir ?? directory,
          command: input.args.command,
          exit,
          output: output.metadata?.output ?? output.output ?? '',
        },
        sessionMeter(client, input.sessionID),
      );
      for (const { capture, offer } of transitions) {
        if (offer) {
          await client.tui.showToast({ body: { title: 'Cairn', message: offerLine(capture), variant: 'success', duration: 12_000 } });
        }
      }
    } catch (error) {
      store.logError('opencode hook', error);
    }
  };

  return {
    'tool.execute.after': async (input: Parameters<typeof note>[0], output: Parameters<typeof note>[1]) => {
      if (input.tool !== 'bash') return;
      const mine = queue.then(() => note(input, output));
      queue = mine;
      await mine;
    },
  };
};

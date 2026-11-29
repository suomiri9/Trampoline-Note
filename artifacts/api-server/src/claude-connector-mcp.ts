// Minimal, read-only MCP server (Streamable HTTP, JSON responses, stateless)
// so the athlete can add Trampoline Note as a custom connector in Claude.
//
// Only the parts of the protocol a tools-only server needs are handled:
// initialize, ping, tools/list, tools/call, and notifications (acknowledged
// with 202). Every tool READS the signed-in athlete's data; nothing here can
// change or delete anything.

export const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
const LATEST_PROTOCOL = MCP_PROTOCOL_VERSIONS[0];

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

const SERVER_INFO = { name: "trampoline-note", title: "Trampoline Note", version: "1.0.0" };

const INSTRUCTIONS =
  "Read-only access to one athlete's Trampoline Note training log: training notes, " +
  "time-of-flight (ToF) sessions, routine scores, execution deductions, their skill " +
  "library and routines, and the WHOOP recovery/sleep/strain the app has linked. " +
  "Dates are the athlete's local yyyy-mm-dd days. Start with get_overview.";

function rpcError(id: JsonRpcResponse["id"], code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/**
 * Handle one JSON-RPC message. Returns null for notifications (no reply).
 */
export async function handleMcpMessage(
  msg: unknown,
  tools: ToolDef[],
): Promise<JsonRpcResponse | null> {
  if (!msg || typeof msg !== "object" || (msg as JsonRpcRequest).jsonrpc !== "2.0") {
    return rpcError(null, -32600, "Invalid Request");
  }
  const req = msg as JsonRpcRequest;
  const isNotification = req.id === undefined;
  if (typeof req.method !== "string") {
    return isNotification ? null : rpcError(req.id ?? null, -32600, "Invalid Request");
  }
  if (isNotification) return null;
  const id = req.id ?? null;

  switch (req.method) {
    case "initialize": {
      const asked = req.params?.["protocolVersion"];
      const protocolVersion =
        typeof asked === "string" && (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked)
          ? asked
          : LATEST_PROTOCOL;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: tools.map(({ name, description, inputSchema }) => ({
            name,
            description,
            inputSchema,
            annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
          })),
        },
      };
    case "tools/call": {
      const name = req.params?.["name"];
      const tool = tools.find((t) => t.name === name);
      if (!tool) return rpcError(id, -32602, `Unknown tool: ${String(name)}`);
      const rawArgs = req.params?.["arguments"];
      const args =
        rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
          ? (rawArgs as Record<string, unknown>)
          : {};
      try {
        const data = await tool.run(args);
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(data) }], isError: false },
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Tool failed";
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: message }], isError: true },
        };
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${req.method}`);
  }
}

/** Handle a POST body: one message or a batch. Returns null when nothing to send. */
export async function handleMcpBody(
  body: unknown,
  tools: ToolDef[],
): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.map((m) => handleMcpMessage(m, tools)))).filter(
      (r): r is JsonRpcResponse => r !== null,
    );
    return replies.length ? replies : null;
  }
  return handleMcpMessage(body, tools);
}

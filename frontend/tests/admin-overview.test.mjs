import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import ts from "typescript";

async function load() {
  // overview.ts only needs format.ts, so both are compiled as one module.
  const sources = await Promise.all(
    ["lib/admin/format.ts", "lib/admin/overview.ts"].map((file) => readFile(file, "utf8")),
  );
  const source = sources.join("\n").replace(/^import .*$/gm, "");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const { attentionItems, formatDateTime, serviceReason } = await load();

function overview(attention = {}) {
  return {
    currency: "UGX",
    attention: {
      orders_waiting: { count: 0, oldest: null, without_date: 0 },
      human_requests_not_sent: { count: 0, last_at: null },
      unsent_messages: { failed: 0, window_closed: 0, retrying: 0, last_failed_at: null },
      services: [],
      ...attention,
    },
  };
}

describe("admin overview", () => {
  it("lists nothing when nothing is wrong", () => {
    assert.deepEqual(attentionItems(overview()), []);
  });

  it("works with a backend that does not report hand-offs yet", () => {
    assert.deepEqual(attentionItems(overview({ human_requests_not_sent: undefined })), []);
  });

  it("does not treat undated old orders as an alarm", () => {
    const data = overview({ orders_waiting: { count: 0, oldest: null, without_date: 4 } });
    assert.deepEqual(attentionItems(data), []);
  });

  it("says what is wrong, with Kampala times", () => {
    const items = attentionItems(
      overview({
        orders_waiting: {
          count: 1,
          oldest: { order_id: 41, value: 85000, placed_at: "2026-12-26T21:30:00Z", waiting_seconds: 1 },
          without_date: 0,
        },
        human_requests_not_sent: { count: 2, last_at: "2026-12-28T09:00:00Z" },
        unsent_messages: { failed: 1, window_closed: 1, retrying: 3, last_failed_at: null },
        services: [{ id: "ai", status: "down", reason: "last_attempts_failed", failures_24h: 3 }],
      }),
    );
    assert.deepEqual(
      items.map((item) => [item.message, item.tone]),
      [
        ["2 requests for a person did not reach the seller", "danger"],
        ["1 order waiting for over 24 hours", "warning"],
        ["1 message could not be sent", "danger"],
        ["1 order update not sent to the customer", "warning"],
        ["3 messages are being retried", "warning"],
        ["AI assistant: down", "danger"],
      ],
    );
    // 21:30 UTC on Saturday is already Sunday in Kampala.
    assert.match(items[1].detail, /order 41, UGX 85,000, placed Sun,? 27 Dec,? 00:30/);
    assert.match(formatDateTime("2026-12-28T09:00:00Z"), /12:00/);
  });

  it("does not call an unused service healthy", () => {
    assert.equal(
      serviceReason({ id: "search", status: "unknown", reason: "not_used_in_24h" }),
      "Not used in the last 24 hours",
    );
  });

  it("has no sample data or old AI provider name left in the console", async () => {
    const files = ["page.tsx", "ai/page.tsx", "logs/page.tsx", "runtime/page.tsx", "messaging/page.tsx"];
    const sources = await Promise.all(
      files.map((file) => readFile(`app/admin/(dashboard)/${file}`, "utf8")),
    );
    assert.doesNotMatch(sources.join("\n"), /sample data|mock|gemini/i);
  });
});

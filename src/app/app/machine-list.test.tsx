import { describe, expect, mock, test } from "bun:test";
import { renderToString } from "react-dom/server";

mock.module("server-only", () => ({}));
mock.module("./actions", () => ({
  createMachineAction: async () => ({ error: null, name: "" }),
  revokeMachineAction: async () => ({ error: null }),
}));

const { MachineList } = await import("./machine-list");

const pending = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "dev-box",
  state: "pending" as const,
  revoked_at: null,
  updated_at: "2026-12-19T12:30:00.000Z",
};

const revoked = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "old-box",
  state: "revoked" as const,
  revoked_at: "2026-12-19T13:45:00.000Z",
  updated_at: "2026-12-19T14:15:00.000Z",
};

describe("MachineList", () => {
  test("shows the empty state when there are no machines", () => {
    const html = renderToString(<MachineList machines={[]} />);

    expect(html).toContain("No machines yet");
    expect(html).not.toContain("<ul");
  });

  test("renders each machine with name, state, and visible timestamp", () => {
    const html = renderToString(<MachineList machines={[pending, revoked]} />);

    expect(html.match(/<li/g)?.length).toBe(2);
    expect(html).toContain("dev-box");
    expect(html).toContain("old-box");
    expect(html).toContain(">pending<");
    expect(html).toContain(">revoked<");
    const visible = html.replaceAll("<!-- -->", "");
    expect(visible).toContain("Updated Dec 19, 2026, 12:30 PM UTC");
    expect(visible).toContain("Updated Dec 19, 2026, 2:15 PM UTC");
    expect(html).not.toContain("No machines yet");
  });

  test("marks revoked machines and hides the revoke action for them", () => {
    const html = renderToString(<MachineList machines={[revoked]} />);

    expect(html).toContain("revoked at");
    expect(html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "")).toContain(
      "revoked at Dec 19, 2026, 1:45 PM UTC",
    );
    expect(html).toContain('<time dateTime="2026-12-19T13:45:00.000Z"');
    expect(html).not.toContain(">Revoke<");
  });

  test("keeps the revoke action available for active machines", () => {
    const html = renderToString(<MachineList machines={[pending]} />);

    expect(html).toContain(">Revoke<");
    expect(html).toContain('aria-label="Revoke dev-box"');
    expect(html).not.toContain("revoked at");
  });
});

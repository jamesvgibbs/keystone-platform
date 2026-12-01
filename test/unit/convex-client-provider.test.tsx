import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ clients: [] as unknown[] }));

vi.mock("convex/react", () => ({
  ConvexReactClient: class {
    constructor(_url: string) { mocks.clients.push(this); }
  },
}));
vi.mock("@clerk/nextjs", () => ({ ClerkProvider: ({ children }: { children: ReactNode }) => children, useAuth: vi.fn() }));
vi.mock("convex/react-clerk", () => ({ ConvexProviderWithClerk: ({ children }: { children: ReactNode }) => children }));


afterEach(() => { cleanup(); mocks.clients.length = 0; vi.unstubAllEnvs(); });

it("reuses one client across workspace provider mounts", async () => {
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://test.convex.cloud");
  const { ConvexClientProvider } = await import("@/components/providers/convex-client-provider");
  const first = render(<ConvexClientProvider><p>First tree</p></ConvexClientProvider>);
  expect(mocks.clients).toHaveLength(1);
  first.rerender(<ConvexClientProvider><p>Updated first tree</p></ConvexClientProvider>);
  expect(mocks.clients).toHaveLength(1);
  render(<ConvexClientProvider><p>Second tree</p></ConvexClientProvider>);
  expect(mocks.clients).toHaveLength(1);
});

"use client";

import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { type ReactNode } from "react";

let sharedClient: ConvexReactClient | undefined;

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  const client = url ? (sharedClient ??= new ConvexReactClient(url)) : null;

  // Never mount Convex consumers without an authenticated provider.
  if (!client) {
    return (
      <main role="alert" className="mx-auto max-w-xl space-y-3 p-8">
        <h1 className="text-2xl font-semibold">Workspace setup is incomplete</h1>
        <p>The application needs its Convex backend configured before you can open this workspace.</p>
        <p className="text-sm">Set NEXT_PUBLIC_CONVEX_URL for this environment and restart the app.</p>
      </main>
    );
  }

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}

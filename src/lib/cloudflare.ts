/**
 * Cloudflare for SaaS integration — Custom hostname management.
 *
 * Requires env vars: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID
 */

const CF_BASE = "https://api.cloudflare.com/client/v4";

function getConfig() {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const zoneId = process.env.CLOUDFLARE_ZONE_ID;
  if (!apiToken) throw new Error("CLOUDFLARE_API_TOKEN is not set");
  if (!zoneId) throw new Error("CLOUDFLARE_ZONE_ID is not set");
  return { apiToken, zoneId };
}

function headers(apiToken: string): HeadersInit {
  return {
    Authorization: `Bearer ${apiToken}`,
    "Content-Type": "application/json",
  };
}

export interface CloudflareHostnameResult {
  id: string;
  hostname: string;
  status: string;
  ssl: { status: string };
  verificationErrors?: string[];
  ownershipVerification?: {
    type: string;
    name: string;
    value: string;
  };
}

/**
 * Create a custom hostname via Cloudflare for SaaS.
 * The agent must CNAME their domain to the fallback origin.
 */
export async function createCustomHostname(
  hostname: string
): Promise<CloudflareHostnameResult> {
  const { apiToken, zoneId } = getConfig();

  const res = await fetch(`${CF_BASE}/zones/${zoneId}/custom_hostnames`, {
    method: "POST",
    headers: headers(apiToken),
    body: JSON.stringify({
      hostname,
      ssl: {
        method: "http",
        type: "dv",
        settings: {
          min_tls_version: "1.2",
        },
      },
    }),
  });

  const data = await res.json();
  if (!data.success) {
    const msg =
      data.errors?.map((e: { message: string }) => e.message).join(", ") ??
      "Unknown Cloudflare error";
    throw new Error(`Failed to create custom hostname: ${msg}`);
  }

  return data.result as CloudflareHostnameResult;
}

/**
 * Check the status of a custom hostname (DNS verification + SSL).
 */
export async function checkHostnameStatus(
  hostnameId: string
): Promise<CloudflareHostnameResult> {
  const { apiToken, zoneId } = getConfig();

  const res = await fetch(
    `${CF_BASE}/zones/${zoneId}/custom_hostnames/${hostnameId}`,
    {
      method: "GET",
      headers: headers(apiToken),
    }
  );

  const data = await res.json();
  if (!data.success) {
    const msg =
      data.errors?.map((e: { message: string }) => e.message).join(", ") ??
      "Unknown Cloudflare error";
    throw new Error(`Failed to check hostname status: ${msg}`);
  }

  return data.result as CloudflareHostnameResult;
}

/**
 * Delete a custom hostname from Cloudflare.
 */
export async function deleteCustomHostname(
  hostnameId: string
): Promise<void> {
  const { apiToken, zoneId } = getConfig();

  const res = await fetch(
    `${CF_BASE}/zones/${zoneId}/custom_hostnames/${hostnameId}`,
    {
      method: "DELETE",
      headers: headers(apiToken),
    }
  );

  const data = await res.json();
  if (!data.success) {
    const msg =
      data.errors?.map((e: { message: string }) => e.message).join(", ") ??
      "Unknown Cloudflare error";
    throw new Error(`Failed to delete custom hostname: ${msg}`);
  }
}

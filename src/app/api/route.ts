import { jsonOk } from "@/lib/server/http";

// Health/contract probe — replaces the framework-scaffold "Hello, world!" stub.
export async function GET() {
  return jsonOk({ ok: true, service: "wasil-ai" });
}

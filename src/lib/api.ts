import "server-only";
import { NextResponse } from "next/server";
import { AuthError } from "./auth";
import { WorkflowError } from "./workflow/lifecycle";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AuthError || e instanceof WorkflowError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: (e as Error).message ?? "Unexpected error" }, 500);
  }
}

export async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new WorkflowError("Invalid JSON body", 400);
  }
}

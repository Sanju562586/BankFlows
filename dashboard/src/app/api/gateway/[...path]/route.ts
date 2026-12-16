import { NextRequest, NextResponse } from "next/server";

const GATEWAY_URL =
  process.env.BANKFLOW_GATEWAY_URL?.replace(/\/$/, "") ||
  "http://localhost:8080";

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const targetPath = path.join("/");
  const search = req.nextUrl.search || "";
  const targetUrl = `${GATEWAY_URL}/${targetPath}${search}`;

  const headers = new Headers();
  const forwardHeaders = [
    "authorization",
    "content-type",
    "idempotency-key",
    "x-idempotency-key",
    "x-user-id",
    "x-user-roles",
    "x-device-fingerprint",
    "user-agent",
    "x-forwarded-for",
  ];

  for (const h of forwardHeaders) {
    const val = req.headers.get(h);
    if (val) {
      headers.set(h, val);
    }
  }

  let body: string | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    try {
      const text = await req.text();
      if (text) body = text;
    } catch {
      // No body
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      signal: controller.signal,
      cache: "no-store",
    });

    const contentType = upstream.headers.get("content-type") || "application/json";
    if (upstream.status === 204 || upstream.status === 304) {
      return new NextResponse(null, { status: upstream.status });
    }
    const responseText = await upstream.text();

    return new NextResponse(responseText, {
      status: upstream.status,
      headers: {
        "content-type": contentType,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to reach API Gateway";
    return NextResponse.json(
      {
        error: "GATEWAY_UNREACHABLE",
        message: `Cannot reach BankFlow API Gateway at ${GATEWAY_URL}: ${message}`,
      },
      { status: 503 }
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

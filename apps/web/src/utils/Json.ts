import type { NextResponse } from 'next/server'
import { NextResponse as Response } from 'next/server'

export function jsonOk<T>(data: T, status = 200): NextResponse<T> {
  return Response.json(data, { status })
}

export function jsonError(
  message: string,
  status = 400,
): NextResponse<{ error: string }> {
  return Response.json({ error: message }, { status })
}

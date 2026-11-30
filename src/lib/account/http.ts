import { NextResponse } from 'next/server'

export const unauthorized = () => NextResponse.json({ error: 'Sign in first' }, { status: 401 })

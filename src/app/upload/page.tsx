'use client'
import { useState, useEffect } from 'react'
import { loggableCars, pickerLabel, type AccessLevel } from '@/lib/garage/levels'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Papa from 'papaparse'
import { Button, Chip, Panel, labelCls } from '@/components/ui'
import { cn } from '@/lib/utils'

interface Vehicle { id: number; name: string; isActive: boolean; level: AccessLevel; ownerLabel: string }

export default function UploadPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const [vehicles, setVehicles]   = useState<Vehicle[]>([])
  const [vehicleId, setVehicleId] = useState<number | null>(null)
  const [file, setFile]           = useState<File | null>(null)
  const [preview, setPreview]     = useState<string[][]>([])
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult]       = useState<{ inserted: number; skipped: number } | null>(null)
  const [error, setError]         = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  useEffect(() => {
    fetch('/api/vehicles')
      .then(r => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then((all: Vehicle[]) => {
        const vs = loggableCars(all)
        setVehicles(vs)
        const active = vs.find(v => v.isActive) ?? vs[0]
        if (active) setVehicleId(active.id)
      })
      .catch(() => setError('Could not load your cars. Reload the page to try again.'))
  }, [])

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f)
    setResult(null)
    setError('')
    Papa.parse(f, {
      preview: 5,
      complete: (r) => setPreview(r.data as string[][]),
    })
  }

  async function handleUpload() {
    if (!file) return
    setSubmitting(true)
    setError('')
    try {
      const text = await file.text()
      const res = await fetch('/api/fillups/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: text, vehicleId }),
      })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? 'Import failed')
      setResult(j)
      if (j.inserted > 0) {
        router.replace(`/?updated=${Date.now()}`)
        router.refresh()
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (status === 'loading') return null

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <p className="font-condensed text-xs tracking-[0.15em] uppercase text-red-500 mb-1">Bring your history</p>
        <h1 className="font-display text-5xl tracking-wide text-white">IMPORT CSV</h1>
        <p className="text-gray-400 text-sm mt-2">
          Rows that match an existing date and odometer are skipped, so it&apos;s safe to import the same file twice.
        </p>
      </div>

      <Panel className="p-5 sm:p-6 space-y-5">
        {vehicles.length > 1 && (
          <div className="space-y-1.5">
            <p id="import-vehicle" className={labelCls}>Vehicle</p>
            <div role="radiogroup" aria-labelledby="import-vehicle" className="flex flex-wrap gap-2">
              {vehicles.map(v => (
                <Chip key={v.id} role="radio" selected={vehicleId === v.id} onClick={() => setVehicleId(v.id)}>
                  {pickerLabel(v)}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <label htmlFor="csv-file" className={cn(labelCls, 'block')}>CSV File</label>
          <p className="text-sm text-gray-400">
            Needs <code className="text-gray-200">Date, Odometer, Cost, Gallons</code>. We calculate miles, $/gal and MPG for you, so other columns are optional.
          </p>
          <input
            id="csv-file"
            type="file"
            accept=".csv,text/csv"
            onChange={handleFile}
            className="block w-full text-sm text-gray-300 file:mr-4 file:min-h-[44px] file:px-4 file:rounded-xl file:border file:border-line file:bg-ink file:text-gray-200 file:font-condensed file:uppercase file:tracking-wider hover:file:border-gray-500 file:cursor-pointer"
          />
        </div>

        {preview.length > 0 && (
          <div className="space-y-2">
            <p className={labelCls}>Preview (first 5 rows)</p>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <tbody>
                  {preview.map((row, i) => (
                    <tr key={i} className={i === 0 ? 'bg-panel text-gray-400 font-condensed uppercase text-xs tracking-wider' : 'border-t border-line text-gray-200'}>
                      {row.map((cell, j) => (
                        <td key={j} className="px-3 py-2 whitespace-nowrap">{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {result && (
          <div role="status" className="bg-emerald-900/20 border border-emerald-900/60 rounded-xl p-4 text-sm">
            <span className="text-emerald-300 font-semibold">
              Imported {result.inserted} fill-up{result.inserted !== 1 ? 's' : ''}
            </span>
            {result.skipped > 0 && (
              <span className="text-gray-400 ml-2">({result.skipped} already logged, skipped)</span>
            )}
          </div>
        )}

        <Button variant="primary" size="lg" onClick={handleUpload} disabled={!file || submitting || vehicleId == null} className="w-full">
          {submitting ? 'Importing…' : 'Import'}
        </Button>
      </Panel>
    </div>
  )
}

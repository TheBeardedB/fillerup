import Link from 'next/link'
import { Panel, labelCls } from '@/components/ui'
import { CarDetails, LevelChip, type GarageCar } from './CarDetails'

export type ActiveCar = GarageCar & { avgMpg: number | null; milesSinceOilChange: number | null }

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex-1 rounded-xl border border-line px-3 py-2">
      <div className={labelCls}>{label}</div>
      <div className="font-display text-xl text-white">{value}</div>
    </div>
  )
}

/** The active car in full, above every garage, with the user's access level in the corner. */
export function ActiveCarCard({ car }: { car: ActiveCar }) {
  return (
    <section aria-labelledby="active-vehicle">
      <h2 id="active-vehicle" className={`${labelCls} mb-2`}>Active vehicle</h2>
      <Panel className="relative overflow-hidden border-emerald-900/60 p-5">
        <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
        <div className="flex items-start justify-between gap-3 mb-1">
          <Link href={`/garage/${car.id}`} className="font-display text-3xl tracking-wide text-white hover:text-red-400 transition-colors">
            {car.name}
          </Link>
          <LevelChip level={car.level} />
        </div>
        <div className="flex gap-2 my-3">
          <Stat label="Fill-ups" value={String(car.fillupCount)} />
          <Stat label="Avg MPG" value={car.avgMpg == null ? '—' : car.avgMpg.toFixed(1)} />
          <Stat label="Since oil" value={car.milesSinceOilChange == null ? '—' : `${car.milesSinceOilChange.toLocaleString()} mi`} />
        </div>
        <CarDetails car={car} showFillupCount={false} />
      </Panel>
    </section>
  )
}

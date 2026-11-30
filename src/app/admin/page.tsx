import { notFound } from 'next/navigation'
import { getAdmin } from '@/lib/admin/http'
import { AdminDashboard } from '@/components/admin/AdminDashboard'

export const dynamic = 'force-dynamic'

export default async function AdminPage() {
  const admin = await getAdmin()
  if (!admin) notFound()
  return <AdminDashboard selfId={admin.id} />
}

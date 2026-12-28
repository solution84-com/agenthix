import type { ReactNode } from 'react'
import { AppLayout } from '../../shared/layouts/AppLayout'
import { PlaceMobileHeader } from '../../places/components/PlaceMobileHeader'

/** A page opened from a row of Settings (a phone, connections): Settings stays one step back, and `under` the page between them. */
export function SettingsSubpage({ title, under, children }: { title: string; under?: { label: string; href: string }; children: ReactNode }) {
  return (
    <AppLayout breadcrumbs={[{ label: 'Settings', href: '/settings' }, ...(under ? [under] : []), { label: title }]}
      mobileHeader={under && <PlaceMobileHeader backHref={under.href} title={title} />}>
      <div className="px-4 lg:px-10 py-9 max-w-[860px]">{children}</div>
    </AppLayout>
  )
}

import type { PhoneAction } from '../../shared/layouts/phoneActions'
import type { PinKindName } from '../pinTypes'
import { usePinToggle } from './usePinToggle'

/**
 * The row of a page's phone ⋯ that pins or unpins it (navigation P20; owner, 5 Dec): where a phone's top bar holds the
 * page's name, the pin is in its options. None before the pins are read or without an item; `dialog` says a failure.
 */
export function usePinPhoneAction(kind: PinKindName, itemId: string | null, name: string): { action: PhoneAction | null; dialog: React.ReactNode } {
  const pin = usePinToggle(kind, itemId ?? '')
  const action: PhoneAction | null = itemId && pin.ready
    ? { label: `${pin.pinned ? 'Unpin' : 'Pin'} ${name}`, icon: pin.pinned ? 'unpin' : 'pin', onSelect: () => { if (!pin.busy) void pin.toggle() } }
    : null
  return { action, dialog: pin.dialog }
}

import { useChatPlace } from '../../../chat/useChatPlace'
import { placeNavOf } from '../../../places/placeNav'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import { yourSpaceNav } from './yourSpaceNav'

/**
 * Your space's one menu, read as its own page reads it; undefined until the person and their space are known. The
 * section is the address's: none away from Your space (Home, All spaces), so no row says "you are here" (design-2 S2).
 */
export function useYourSpaceNav(section: string): PlaceNav | undefined {
  const place = useChatPlace()
  return place ? yourSpaceNav(placeNavOf(place, section)) : undefined
}

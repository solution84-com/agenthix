/** A date as a plan shows it everywhere: "14 Mar 2027". A due date is a day, in no time zone. */
export function planDay(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

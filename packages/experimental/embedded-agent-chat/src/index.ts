/** DSH discovers Host plugins by scanning this file for the apply declaration. */
import { apply as applyHost } from './host.ts'

/** Delegate the Loader entry to the Host side of this package. */
export function apply(): void {
  applyHost()
}

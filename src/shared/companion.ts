import { z } from 'zod'

/** Atlas on a phone or iPad over the home network: whether it is on, and how to pair. */
export const CompanionStatusSchema = z.object({
  on: z.boolean(),
  /** The address the phone opens, e.g. http://192.168.1.20:47900. */
  url: z.string().nullable(),
  /** The one-time pairing link inside the QR code. */
  pairUrl: z.string().nullable(),
  /** The QR code as a data: URL. */
  qr: z.string().nullable(),
  /** Phones connected right now. */
  phones: z.number(),
})
export type CompanionStatus = z.infer<typeof CompanionStatusSchema>

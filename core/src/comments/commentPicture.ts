/**
 * A picture of an image's commented area, for the turn (the unit's comments spec, *the part and re-finding it*,
 * section 1; security rule 15; site protocol 1.4), on the control channel: hq names a place's image file and the
 * area as fractions of the image as it is shown; the site opens the file through the same checked read as every file
 * it serves (`openSiteFile`: no link, no second hard link, inside the place), decodes it within the limits below, and
 * answers the area as a small picture with the fingerprint of the content it was cut from. The picture is made when
 * the turn is built and is never stored or logged, on either side.
 *
 * A site before 1.4 answers `unknown_method` (hq refuses the call before sending it), and the turn then says no
 * picture was available.
 */
import type { PlaceFileRef } from '../files/refs.js'

export const FILE_CUT_PICTURE_METHOD = 'file.cutPicture'

export const CUT_PICTURE_LIMITS = {
  /** The most of a file the site reads to cut a picture from. */
  sourceBytes: 16 * 1024 * 1024,
  /** The most pixels the site decodes from one image: the same bound hq's own picture decoding uses. */
  sourcePixels: 50_000_000,
  /** The longest side of the picture given, in pixels; a larger area is scaled down to fit, a smaller one kept. */
  edge: 1024,
  /** The most bytes of the picture given, before it is written as base64. */
  pictureBytes: 1024 * 1024,
  /** How long the site gives one cut, from opening the file to the encoded picture. */
  timeMs: 8000,
} as const

/** The formats a picture is cut from: never SVG, PDF, TIFF or HEIF, whose decoders are not given untrusted bytes. */
export const CUT_PICTURE_SOURCE_MIMES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const

export const CUT_PICTURE_MIMES = ['image/png', 'image/jpeg'] as const
export type CutPictureMime = (typeof CUT_PICTURE_MIMES)[number]

/** `area`: left, top, width and height, each a fraction of the image as it is shown (after its orientation). */
export type FileCutPictureParams = { file: PlaceFileRef; area: [number, number, number, number] }

/**
 * Why no picture was cut. `outside`: the area is not within the image. `not-an-image`: the content is not one of the
 * source formats. `unreadable`: it claims to be one but does not decode. `too-large`: over the bytes or pixels
 * allowed. `timed-out`: over the time allowed. `busy`: the site is already cutting as many as it may at once.
 */
export type FileCutPictureRefusal =
  | 'not-found' | 'not-a-file' | 'linked' | 'outside' | 'not-an-image' | 'unreadable' | 'too-large' | 'timed-out' | 'busy'

export type FileCutPictureResult =
  | { ok: true; mediaType: CutPictureMime; data: string; width: number; height: number; fingerprint: string }
  | { ok: false; refusal: FileCutPictureRefusal }

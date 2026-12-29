import Compression
import Foundation

/// As large as the image makes it, and no larger.
public let mostDisk: UInt64 = 40 << 30

/// Reads the disk of the Computer image (computer/docker/Dockerfile), a qcow2 file as `qemu-img convert -c` writes it, into the
/// plain file macOS starts a machine from. What is empty in it takes no space. Any other kind of qcow2 is refused.
/// It is under its own name only once all of it is there.
public func unpackDisk(from source: URL, to target: URL) throws {
  let file = try FileHandle(forReadingFrom: source)
  defer { try? file.close() }
  let length = try file.seekToEnd()

  func bytes(at offset: UInt64, _ count: Int) throws -> [UInt8] {
    guard count >= 0, offset <= length, UInt64(count) <= length - offset else { throw Problem("The disk file ends early.") }
    try file.seek(toOffset: offset)
    guard let data = try file.read(upToCount: count), data.count == count else { throw Problem("The disk file ends early.") }
    return [UInt8](data)
  }
  func number(_ from: [UInt8], _ at: Int, _ size: Int) -> UInt64 { from[at..<at + size].reduce(0) { $0 << 8 | UInt64($1) } }

  let header = try bytes(at: 0, 112)
  let version = number(header, 4, 4)
  guard number(header, 0, 4) == 0x5146_49fb, version == 2 || version == 3 else { throw Problem("The disk file is not a qcow2 file.") }
  let clusterBits = Int(number(header, 20, 4)), size = number(header, 24, 8)
  let firstTableEntries = Int(number(header, 36, 4)), firstTable = number(header, 40, 8)
  let otherCompression = version == 3 && number(header, 100, 4) > 104 && header[104] != 0
  guard number(header, 8, 8) == 0, number(header, 32, 4) == 0, version == 2 || number(header, 72, 8) == 0, !otherCompression,
        (9...21).contains(clusterBits), size > 0, size <= mostDisk else { throw Problem("The disk file is of a kind that isn't read here.") }
  let cluster = 1 << clusterBits, perTable = cluster / 8
  guard UInt64(firstTableEntries) * UInt64(perTable) * UInt64(cluster) >= size, firstTableEntries <= 1 << 22 else { throw Problem("The disk file's table is too short.") }

  let part = target.path + ".part"
  unlink(part)
  let out = open(part, O_CREAT | O_EXCL | O_WRONLY | O_CLOEXEC, 0o600)
  guard out >= 0 else { throw Problem("The disk could not be written: \(String(cString: strerror(errno)))") }
  defer { close(out); unlink(part) }
  guard ftruncate(out, off_t(size)) == 0 else { throw Problem("The disk could not be made as large as it is.") }

  let place: UInt64 = 0x00ff_ffff_ffff_fe00
  let sizeBits = clusterBits - 8, offsetBits = 62 - sizeBits
  let plain = UnsafeMutablePointer<UInt8>.allocate(capacity: cluster)
  defer { plain.deallocate() }
  let first = try bytes(at: firstTable, firstTableEntries * 8)
  for i in 0..<firstTableEntries {
    let table = number(first, i * 8, 8) & place
    if table == 0 { continue }
    let second = try bytes(at: table, cluster)
    for j in 0..<perTable {
      let entry = number(second, j * 8, 8)
      let at = (UInt64(i) * UInt64(perTable) + UInt64(j)) * UInt64(cluster)
      if entry == 0 || at >= size { continue }
      let whole = Int(min(UInt64(cluster), size - at))
      if entry & 1 << 62 != 0 {
        let from = entry & (1 << UInt64(offsetBits) - 1)
        let sectors = (entry >> UInt64(offsetBits)) & (1 << UInt64(sizeBits) - 1) + 1
        let most = min(sectors * 512 - (from & 511), length - min(from, length))
        let packed = try bytes(at: from, Int(most))
        guard compression_decode_buffer(plain, cluster, packed, packed.count, nil, COMPRESSION_ZLIB) == cluster else { throw Problem("A part of the disk file does not unpack.") }
      } else {
        if entry & place == 0 || entry & 1 != 0 { continue }
        let part = try bytes(at: entry & place, cluster)
        plain.update(from: part, count: cluster)
      }
      var written = 0
      while written < whole {
        let n = pwrite(out, plain + written, whole - written, off_t(at) + off_t(written))
        guard n > 0 else { throw Problem("The disk could not be written: \(String(cString: strerror(errno)))") }
        written += n
      }
    }
  }
  guard fsync(out) == 0, rename(part, target.path) == 0 else { throw Problem("The disk could not be written.") }
}

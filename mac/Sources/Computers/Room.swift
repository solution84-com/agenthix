import Foundation

let gigabyte: UInt64 = 1 << 30
/// By gigabytes of memory, as core's `COMPUTER_SIZES`: the processors that go with it.
let sizes = [4: 2, 12: 4]
/// Whatever is asked for, and whatever the settings say.
let mostComputers = 4
/// The share of the Mac's memory, and of its disk, left alone.
let kept: UInt64 = 4
/// With less free than this, the Computer that wrote most is ended, where that gives something back.
let diskFloor = 10 * gigabyte
let worthEnding = gigabyte

struct Memory { let whole: UInt64, docker: UInt64, pressed: Bool }
struct Disk {
  let whole: UInt64, free: UInt64
  /// What each Computer there may still write.
  let owed: [UInt64]
}

/// `small`: never, on this Mac. `full`: not now.
func room(_ gb: Int, beside there: [Int], _ memory: Memory, _ disk: Disk) -> String {
  let asked = UInt64(gb) * gigabyte, aside = memory.docker + memory.whole / kept
  let most = memory.whole > aside ? memory.whole - aside : 0
  if asked > most { return "small" }
  let taken = there.reduce(0) { $0 + UInt64($1) * gigabyte }
  let promised = disk.owed.reduce(mostDisk, +) + diskFloor
  let fits = there.count < mostComputers && taken + asked <= most && !memory.pressed && disk.free >= promised && disk.free >= disk.whole / kept
  return fits ? "yes" : "full"
}

func toEnd(free: UInt64, wrote: [String: UInt64]) -> String? {
  guard free < diskFloor, let (id, much) = wrote.max(by: { $0.value < $1.value }), much >= worthEnding else { return nil }
  return id
}

func memoryNow(dockerGb: Int) -> Memory {
  var level: Int32 = 0, size = MemoryLayout<Int32>.size
  // 1 is normal; what can't be read is taken for pressure.
  let read = sysctlbyname("kern.memorystatus_vm_pressure_level", &level, &size, nil, 0) == 0
  return Memory(whole: ProcessInfo.processInfo.physicalMemory, docker: UInt64(dockerGb) * gigabyte, pressed: !read || level != 1)
}

func diskNow(at folder: String) throws -> (whole: UInt64, free: UInt64) {
  var its = statfs()
  guard statfs(folder, &its) == 0 else { throw Problem("The disk can't be measured.") }
  return (UInt64(its.f_blocks) * UInt64(its.f_bsize), UInt64(its.f_bavail) * UInt64(its.f_bsize))
}

/// What a file takes of the disk, which for a disk that is mostly empty is far less than its size.
func taken(by path: String) -> UInt64 {
  var its = stat()
  return stat(path, &its) == 0 ? UInt64(its.st_blocks) * 512 : 0
}

import Foundation
import Virtualization

/// The child: one Computer. It has no network card and no folder of the Mac's. It never has the Site's secret: a line to
/// the Site's door is handed to the parent over descriptor 0, and when that closes, this Computer ends.
let mostLines = 150
private enum Line: UInt32, CaseIterable { case internet = 1, door, clock }

/// A line of which one side has closed is kept while the other still sends, and given up once that was silent this long.
private let longestHalf: TimeInterval = 300
private final class Half {
  private let lock = NSLock()
  private var closed = false
  var isClosed: Bool { get { lock.withLock { closed } } set { lock.withLock { closed = newValue } } }
}

private func pump(_ from: Int32, _ to: Int32, _ half: Half) {
  let size = 256 * 1024, buffer = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: 16)
  defer { buffer.deallocate(); half.isClosed = true }
  var look = timeval(tv_sec: 30, tv_usec: 0), heard = Date()
  setsockopt(from, SOL_SOCKET, SO_RCVTIMEO, &look, socklen_t(MemoryLayout<timeval>.size))
  while true {
    let n = read(from, buffer, size)
    if n < 0, errno == EAGAIN || errno == EINTR, !half.isClosed || Date().timeIntervalSince(heard) < longestHalf { continue }
    if n <= 0 { break }
    heard = Date()
    var sent = 0
    while sent < n {
      let w = write(to, buffer + sent, n - sent)
      if w <= 0 { shutdown(from, SHUT_RD); return }
      sent += w
    }
  }
  shutdown(to, SHUT_WR)
}
private func join(_ one: Int32, _ other: Int32) {
  let back = DispatchGroup(), half = Half()
  back.enter()
  Thread { pump(one, other, half); back.leave() }.start()
  pump(other, one, half)
  back.wait()
  close(one)
  close(other)
}

/// Four bytes of address and two of port, answered with one: 0 is connected, 1 not reached, 2 refused.
private func internet(_ fd: Int32, _ refused: [UInt32]) {
  var six = [UInt8](repeating: 0, count: 6), got = 0
  while got < 6 {
    let n = six.withUnsafeMutableBytes { read(fd, $0.baseAddress! + got, 6 - got) }
    if n <= 0 { close(fd); return }
    got += n
  }
  let (ip, port) = asked(six)
  func no(_ why: UInt8) { var a = why; write(fd, &a, 1); close(fd) }
  guard mayReach(ip, port: port, refused: refused), let out = wayOut() else {
    print("refused \(text(ip)):\(port)")
    return no(2)
  }
  guard let s = dial(ip, port, through: out) else { return no(1) }
  var yes: UInt8 = 0
  write(fd, &yes, 1)
  join(fd, s)
}
private func door(_ fd: Int32) {
  guard let (mine, its) = pair() else { close(fd); return }
  let handed = hand(its, over: 0)
  close(its)
  if handed { join(fd, mine) } else { close(mine); close(fd) }
}
private func time(_ fd: Int32) {
  var now = Date().timeIntervalSince1970.bitPattern.bigEndian
  write(fd, &now, 8)
  close(fd)
}

private final class Lines: NSObject, VZVirtioSocketListenerDelegate, VZVirtualMachineDelegate {
  private var open = 0
  private let refused: [UInt32]
  init(_ refused: [UInt32]) { self.refused = refused }

  func listener(_ l: VZVirtioSocketListener, shouldAcceptNewConnection c: VZVirtioSocketConnection, from d: VZVirtioSocketDevice) -> Bool {
    guard open < mostLines, let kind = Line(rawValue: c.destinationPort) else { return false }
    let fd = dup(c.fileDescriptor), refused = self.refused
    guard fd >= 0 else { return false }
    open += 1
    Thread {
      switch kind {
      case .internet: internet(fd, refused)
      case .door: door(fd)
      case .clock: time(fd)
      }
      c.close()
      DispatchQueue.main.async { self.open -= 1 }
    }.start()
    return true
  }
  func guestDidStop(_ v: VZVirtualMachine) { exit(0) }
  func virtualMachine(_ v: VZVirtualMachine, didStopWithError e: Error) { print("it failed: \(e.localizedDescription)"); exit(1) }
}

/// Keeps the last of what it prints in `file`, written again at most once a second.
private func keepPrinted(from pipe: Pipe, in file: URL) {
  let q = DispatchQueue(label: "printed")
  var printed = Printed(), due = false
  pipe.fileHandleForReading.readabilityHandler = { h in
    let d = h.availableData
    if d.isEmpty { h.readabilityHandler = nil; return }
    q.sync {
      printed.add(d)
      if due { return }
      due = true
      q.asyncAfter(deadline: .now() + 1) { due = false; try? printed.last.write(to: file) }
    }
  }
}

private func configuration(_ folder: URL, gb: Int, cpus: Int, printed: Pipe) throws -> VZVirtualMachineConfiguration {
  let c = VZVirtualMachineConfiguration(), boot = VZLinuxBootLoader(kernelURL: folder.appendingPathComponent("kernel"))
  // The last word is what turns the Computer's own side of the lines on (computer-way-out.service).
  boot.commandLine = "root=/dev/vda rw console=hvc0 quiet panic=5 agenthix.network=lines"
  c.bootLoader = boot
  c.platform = VZGenericPlatformConfiguration()
  c.cpuCount = cpus
  c.memorySize = UInt64(gb) * gigabyte
  let console = VZVirtioConsoleDeviceSerialPortConfiguration()
  console.attachment = VZFileHandleSerialPortAttachment(fileHandleForReading: nil, fileHandleForWriting: printed.fileHandleForWriting)
  c.serialPorts = [console]
  c.entropyDevices = [VZVirtioEntropyDeviceConfiguration()]
  c.memoryBalloonDevices = [VZVirtioTraditionalMemoryBalloonDeviceConfiguration()]
  c.socketDevices = [VZVirtioSocketDeviceConfiguration()]
  c.networkDevices = []
  c.storageDevices = try [("disk.raw", false), ("told.iso", true)].map { name, readOnly in
    VZVirtioBlockDeviceConfiguration(attachment: try VZDiskImageStorageDeviceAttachment(url: folder.appendingPathComponent(name), readOnly: readOnly))
  }
  try c.validate()
  return c
}

/// `folder` holds disk.raw, told.iso and kernel. It says "started" once the machine runs, which the parent waits for.
public func runMachine(_ folder: URL, gb: Int, cpus: Int, refused: [UInt32]) throws -> Never {
  setvbuf(stdout, nil, _IOLBF, 0)
  signal(SIGPIPE, SIG_IGN)
  signal(SIGTERM, SIG_IGN)
  signal(SIGINT, SIG_IGN)
  allowManyFiles()
  guard let lock = lockFile(folder.appendingPathComponent(lockName).path) else { throw Problem("This Computer runs already.") }
  try enterSandbox(folder.path)
  let printed = Pipe()
  keepPrinted(from: printed, in: folder.appendingPathComponent("printed"))
  let vm = VZVirtualMachine(configuration: try configuration(folder, gb: gb, cpus: cpus, printed: printed)), lines = Lines(refused)
  vm.delegate = lines
  let listeners = Line.allCases.map { kind in let l = VZVirtioSocketListener(); l.delegate = lines; return (kind.rawValue, l) }
  vm.start { result in
    if case .failure(let e) = result { print("not started: \(e.localizedDescription)"); exit(1) }
    for (port, l) in listeners { (vm.socketDevices[0] as! VZVirtioSocketDevice).setSocketListener(l, forPort: port) }
    print("started")
  }
  Thread {
    var byte: UInt8 = 0
    while read(0, &byte, 1) > 0 {}
    DispatchQueue.main.async {
      vm.stop { _ in exit(0) }
      DispatchQueue.main.asyncAfter(deadline: .now() + 3) { exit(1) }
    }
  }.start()
  withExtendedLifetime((vm, lines, listeners, lock)) { RunLoop.main.run() }
  exit(0)
}

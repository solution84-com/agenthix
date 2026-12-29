import Foundation

private func matches(_ text: String, _ shape: String) -> Bool {
  text.range(of: "\\A(?:\(shape))\\z", options: .regularExpression) != nil
}
func isId(_ text: String) -> Bool { matches(text, "[a-z0-9]([a-z0-9-]{0,34}[a-z0-9])?") }
func isTicket(_ text: String) -> Bool { matches(text, "[A-Za-z0-9_-]{1,200}") }

/// Whose a Computer is, as the Site said it, and what it proves itself with: said back in the list, for a Site or an HQ that lost
/// it. In memory alone, since a Computer ends with the helper.
struct Kept {
  let of: [String: Any], startedAt = Date()
  var secretHash: String?
  var said: [String: Any] {
    of.merging(["secretHash": secretHash ?? NSNull(), "startedAt": ISO8601DateFormatter().string(from: startedAt)]) { _, ours in ours }
  }
}

private final class One {
  enum State: String { case starting, running, ended }
  var state = State.starting
  var kept: Kept?
  let process = Process(), gb: Int, control: Int32
  /// What its disk took as it was cloned, so what it wrote is what it takes beyond that.
  let atFirst: UInt64
  var lines = 0
  init(_ gb: Int, control: Int32, atFirst: UInt64) { self.gb = gb; self.control = control; self.atFirst = atFirst }
}

/// The parent's side of every Computer: what may start, and one child for each. All of it but `state`, `kept` and `lines`, which
/// `lock` guards, is used on one queue, so that no two asks are at work at once.
public final class Computers {
  private let settings: Settings, site: Site, own: Int32
  private let lock = NSLock()
  private var all: [String: One] = [:]
  /// On a clock that stops while the Mac sleeps.
  private var apartSince: UInt64? = clock_gettime_nsec_np(CLOCK_UPTIME_RAW)
  private static let mostApart: UInt64 = 3600 * 1_000_000_000
  private var endedForDisk: UInt64?

  public init(_ settings: Settings, _ site: Site) throws {
    self.settings = settings
    self.site = site
    try FileManager.default.createDirectory(atPath: settings.folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    guard chmod(settings.folder, 0o700) == 0, let own = lockFile("\(settings.folder)/\(lockName)") else { throw Problem("Another helper has this folder.") }
    self.own = own
    var folder = URL(fileURLWithPath: settings.folder), out = URLResourceValues()
    out.isExcludedFromBackup = true
    try? folder.setResourceValues(out)
    try clearLeftovers(in: settings.folder)
  }

  public func answer(_ ask: [String: Any]) throws -> Any {
    switch ask["ask"] as? String {
    case "here": return true
    case "list": return lock.withLock { all.map { id, one in ["id": id, "state": one.state.rawValue].merging(one.kept.map { ["of": $0.said] } ?? [:]) { a, _ in a } as [String: Any] } }
    case "room": return try roomNow(size(ask))
    case "start":
      let gb = try size(ask), id = try id(ask)
      guard let ticket = ask["ticket"] as? String, isTicket(ticket) else { throw Problem("That is not a ticket.") }
      guard all[id] == nil else { throw Problem("That Computer is there already.") }
      let there = try roomNow(gb)
      if there == "yes" {
        try start(id, gb, ticket)
        if let of = ask["of"] as? [String: Any] { lock.withLock { all[id]?.kept = Kept(of: of) } }
      }
      return there
    case "entered":
      let id = try id(ask)
      guard let hash = ask["secretHash"] as? String, isTicket(hash) else { throw Problem("That is not a secret's hash.") }
      guard all[id] != nil else { throw Problem("That Computer is not there.") }
      lock.withLock { all[id]?.kept?.secretHash = hash }
      return true
    case "end":
      try end(id(ask))
      return true
    default: throw Problem("That is not known here.")
    }
  }
  private func id(_ ask: [String: Any]) throws -> String {
    guard let id = ask["id"] as? String, isId(id) else { throw Problem("That is not a Computer's id.") }
    return id
  }
  private func size(_ ask: [String: Any]) throws -> Int {
    guard let gb = ask["gb"] as? Int, sizes[gb] != nil else { throw Problem("That is not a size.") }
    return gb
  }

  private func path(_ id: String, _ file: String? = nil) -> String { "\(settings.folder)/\(folderPrefix)\(id)" + (file.map { "/\($0)" } ?? "") }
  private func wrote(_ id: String, _ one: One) -> UInt64 {
    let now = taken(by: path(id, "disk.raw"))
    return now > one.atFirst ? now - one.atFirst : 0
  }
  private func roomNow(_ gb: Int) throws -> String {
    let disk = try diskNow(at: settings.folder), owed = all.map { mostDisk - min(mostDisk, wrote($0.key, $0.value)) }
    return room(gb, beside: all.values.map(\.gb), memoryNow(dockerGb: settings.dockerGb), Disk(whole: disk.whole, free: disk.free, owed: owed))
  }

  private func start(_ id: String, _ gb: Int, _ ticket: String) throws {
    do { try startNow(id, gb, ticket) } catch {
      if all[id] == nil { try? FileManager.default.removeItem(atPath: path(id)) }
      throw error
    }
  }
  private func startNow(_ id: String, _ gb: Int, _ ticket: String) throws {
    let files = FileManager.default
    try files.createDirectory(atPath: path(id), withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    for (from, to) in [(settings.disk, "disk.raw"), (settings.kernel, "kernel")] {
      guard clonefile(from, path(id, to), 0) == 0 else { throw Problem("The disk could not be cloned: \(String(cString: strerror(errno)))") }
    }
    try tell(id, ticket)
    guard let (mine, its) = pair() else { throw Problem("The Computer could not be started.") }
    let one = One(gb, control: mine, atFirst: taken(by: path(id, "disk.raw"))), child = one.process, out = Pipe()
    child.executableURL = Bundle.main.executableURL
    child.arguments = ["machine", path(id), "\(gb)", "\(sizes[gb]!)"] + settings.refused
    child.environment = [:]
    child.standardInput = FileHandle(fileDescriptor: its, closeOnDealloc: false)
    child.standardOutput = out
    child.standardError = out
    child.terminationHandler = { [lock] p in
      say("\(id) ended, \(p.terminationStatus)")
      lock.withLock { one.state = .ended }
    }
    listen(to: out, id, one)
    defer { close(its) }
    do { try child.run() } catch { close(mine); throw Problem("The Computer could not be started.") }
    lock.withLock { all[id] = one }
    Thread { [lock, site] in
      while let fd = taken(from: mine) {
        // The child keeps to this too. This holds where one no longer does as it was made to.
        guard lock.withLock({ if one.lines >= mostLines { return false }; one.lines += 1; return true }) else { close(fd); continue }
        site.door(fd, of: id) { lock.withLock { one.lines -= 1 } }
      }
    }.start()
  }

  /// On a small disk of its own, which cloud-init's readers know by its name, and never in an argument.
  private func tell(_ id: String, _ ticket: String) throws {
    let told = path(id, "told")
    try FileManager.default.createDirectory(atPath: told, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    try JSONSerialization.data(withJSONObject: ["site": "http://10.77.0.1:4203", "computerId": id, "ticket": ticket]).write(to: URL(fileURLWithPath: "\(told)/user-data"))
    let write = Process()
    write.executableURL = URL(fileURLWithPath: "/usr/bin/hdiutil")
    write.arguments = ["makehybrid", "-quiet", "-iso", "-joliet", "-default-volume-name", "cidata", "-o", path(id, "told.iso"), told]
    try write.run()
    write.waitUntilExit()
    try FileManager.default.removeItem(atPath: told)
    guard write.terminationStatus == 0 else { throw Problem("What the Computer is told could not be written.") }
  }

  /// "started" is all that is taken from it. The rest is for the log, so many lines a minute.
  private func listen(to out: Pipe, _ id: String, _ one: One) {
    var some = AtMost(30), rest = Data()
    out.fileHandleForReading.readabilityHandler = { [lock] h in
      let d = h.availableData
      if d.isEmpty { h.readabilityHandler = nil; return }
      rest.append(d)
      while let at = rest.firstIndex(of: 10) {
        let line = String(decoding: rest[rest.startIndex..<at].prefix(300).filter { $0 >= 32 && $0 < 127 }, as: UTF8.self)
        rest = Data(rest[(at + 1)...])
        if line == "started" { lock.withLock { if one.state == .starting { one.state = .running } } }
        if some.more() { say("\(id): \(line)") }
      }
      if rest.count > 4096 { rest = Data() }
    }
  }

  private func end(_ id: String) throws {
    if let one = all[id] {
      shutdown(one.control, SHUT_RDWR)
      for _ in 0..<50 where one.process.isRunning { usleep(100_000) }
      if one.process.isRunning { kill(one.process.processIdentifier, SIGKILL); one.process.waitUntilExit() }
      close(one.control)
      lock.withLock { _ = all.removeValue(forKey: id) }
    }
    if FileManager.default.fileExists(atPath: path(id)) { try FileManager.default.removeItem(atPath: path(id)) }
  }
  public func endAll() { for id in Array(all.keys) { try? end(id) } }

  public func linked(_ now: Bool) { apartSince = now ? nil : apartSince ?? clock_gettime_nsec_np(CLOCK_UPTIME_RAW) }

  /// Every few seconds: the Mac's disk is not filled, and no Computer runs on for a Site that is gone.
  public func look() {
    if let since = apartSince, !all.isEmpty, clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - since > Self.mostApart {
      say("the Site was not reached for an hour, so its Computers end")
      endAll()
    }
    // macOS frees the space of what is gone a little later, so the next one is looked at only after a minute.
    let now = clock_gettime_nsec_np(CLOCK_UPTIME_RAW)
    if let last = endedForDisk, now - last < 60 * 1_000_000_000 { return }
    guard let free = try? diskNow(at: settings.folder).free, let id = toEnd(free: free, wrote: Dictionary(uniqueKeysWithValues: all.map { ($0.key, wrote($0.key, $0.value)) })) else { return }
    endedForDisk = now
    say("\(id) is ended: this Mac's disk is nearly full, and it wrote the most")
    try? end(id)
  }
}

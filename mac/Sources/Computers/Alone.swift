import Foundation

/// A lock on a file that goes with the process that has it, however it ends. Nil where another has it.
func lockFile(_ path: String) -> Int32? {
  let fd = open(path, O_CREAT | O_RDWR | O_NOFOLLOW | O_CLOEXEC, 0o600)
  guard fd >= 0 else { return nil }
  var ask = flock(l_start: 0, l_len: 0, l_pid: 0, l_type: Int16(F_WRLCK), l_whence: Int16(SEEK_SET))
  if fcntl(fd, F_SETLK, &ask) == 0 { return fd }
  close(fd)
  return nil
}

/// The process that has the lock on a file; nil where none does.
func holder(of path: String) -> pid_t? {
  let fd = open(path, O_RDWR | O_NOFOLLOW | O_CLOEXEC)
  guard fd >= 0 else { return nil }
  defer { close(fd) }
  var ask = flock(l_start: 0, l_len: 0, l_pid: 0, l_type: Int16(F_WRLCK), l_whence: Int16(SEEK_SET))
  return fcntl(fd, F_GETLK, &ask) == 0 && ask.l_type != Int16(F_UNLCK) ? ask.l_pid : nil
}

let folderPrefix = "c-", lockName = "lock"

/// What an earlier helper left: each of its machines ends by itself once it is gone, and is made to where it does not.
/// Only then does its folder go.
func clearLeftovers(in folder: String, waiting seconds: Int = 10) throws {
  let files = FileManager.default
  for name in try files.contentsOfDirectory(atPath: folder) where name.hasPrefix(folderPrefix) {
    let its = "\(folder)/\(name)", lock = "\(its)/\(lockName)"
    for _ in 0..<seconds * 10 where holder(of: lock) != nil { usleep(100_000) }
    if let pid = holder(of: lock) { kill(pid, SIGKILL); usleep(500_000) }
    guard holder(of: lock) == nil else { throw Problem("A Computer that an earlier helper left doesn't end.") }
    try files.removeItem(atPath: its)
    say("cleared \(name), which an earlier helper left")
  }
}

/// macOS gives a program 256 open files, fewer than one Computer's lines may need.
public func allowManyFiles() {
  var most = rlimit()
  guard getrlimit(RLIMIT_NOFILE, &most) == 0 else { return }
  most.rlim_cur = min(most.rlim_max, 4096)
  setrlimit(RLIMIT_NOFILE, &most)
}

// Hands an open line from one process to the other over a pair of sockets. The C macros for it are not there in Swift: on
// macOS the head is 12 bytes and the one descriptor follows it.
import Foundation

func pair() -> (Int32, Int32)? {
  var two: [Int32] = [0, 0]
  guard socketpair(AF_UNIX, SOCK_STREAM, 0, &two) == 0 else { return nil }
  for s in two { var on: Int32 = 1; setsockopt(s, SOL_SOCKET, SO_NOSIGPIPE, &on, 4); _ = fcntl(s, F_SETFD, FD_CLOEXEC) }
  return (two[0], two[1])
}
private func message(_ control: inout [UInt32], _ go: (inout msghdr) -> Int) -> Int {
  var byte: UInt8 = 0
  return withUnsafeMutablePointer(to: &byte) { b in
    var part = iovec(iov_base: b, iov_len: 1)
    return withUnsafeMutablePointer(to: &part) { p in
      control.withUnsafeMutableBytes { c in
        var m = msghdr(); m.msg_iov = p; m.msg_iovlen = 1; m.msg_control = c.baseAddress; m.msg_controllen = 16
        return go(&m)
      }
    }
  }
}
func hand(_ fd: Int32, over s: Int32) -> Bool {
  var control: [UInt32] = [16, UInt32(bitPattern: SOL_SOCKET), UInt32(SCM_RIGHTS), UInt32(bitPattern: fd)]
  return message(&control) { sendmsg(s, &$0, 0) } == 1
}
/// Nil once the other side is gone.
func taken(from s: Int32) -> Int32? {
  var control: [UInt32] = [0, 0, 0, 0], length: UInt32 = 0
  guard message(&control, { m in let n = recvmsg(s, &m, 0); length = m.msg_controllen; return n }) == 1, length == 16, control[2] == UInt32(SCM_RIGHTS) else { return nil }
  let fd = Int32(bitPattern: control[3]); _ = fcntl(fd, F_SETFD, FD_CLOEXEC)
  return fd
}

import Foundation

/// This home's public address, asked of a public DNS server over the network card or Wi-Fi that Computers use. Asked any
/// other way while a VPN is on, the answer would be the VPN's.
public func homeAddress() -> UInt32? {
  let name = [UInt8]("\u{4}myip\u{7}opendns\u{3}com\u{0}".utf8)
  let question: [UInt8] = [UInt8.random(in: 0...255), UInt8.random(in: 0...255), 1, 0, 0, 1, 0, 0, 0, 0, 0, 0] + name + [0, 1, 0, 1]
  guard let out = wayOut() else { return nil }
  for server in ["208.67.222.222", "208.67.220.220"] {
    guard let s = dial(address(server)!, 53, through: out) else { continue }
    defer { close(s) }
    var longest = timeval(tv_sec: 5, tv_usec: 0)
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &longest, socklen_t(MemoryLayout<timeval>.size))
    guard writeAll(s, Data([0, UInt8(question.count)] + question)), let size = exactly(s, 2),
          let answer = exactly(s, Int(size[0]) << 8 | Int(size[1])), let ip = addressIn(answer, to: question) else { continue }
    return ip
  }
  return nil
}

private func exactly(_ s: Int32, _ count: Int) -> [UInt8]? {
  var got = [UInt8](repeating: 0, count: count), at = 0
  while at < count {
    let n = got.withUnsafeMutableBytes { read(s, $0.baseAddress! + at, count - at) }
    if n <= 0 { return nil }
    at += n
  }
  return got
}

/// The one IPv4 address of an answer to `question`, whose name is given as a pointer back to it.
func addressIn(_ answer: [UInt8], to question: [UInt8]) -> UInt32? {
  let at = question.count
  guard answer.count >= at + 16, answer[0..<2] == question[0..<2], answer[2] & 0x80 != 0, answer[3] & 15 == 0, answer[6..<8] == [0, 1],
        answer[at] & 0xc0 == 0xc0, answer[(at + 2)..<(at + 6)] == [0, 1, 0, 1], answer[(at + 10)..<(at + 12)] == [0, 4] else { return nil }
  return answer[(at + 12)..<(at + 16)].reduce(UInt32(0)) { $0 << 8 | UInt32($1) }
}

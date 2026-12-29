import Foundation
import SystemConfiguration

/// Where a Computer may connect to: public IPv4 addresses, and nothing that is this Mac or a network it is on. It has no
/// network card, so asking here is its only way out (computer/system/usr/local/lib/agenthix/way-out.py).
public struct Network: Equatable {
  public let base: UInt32, mask: UInt32
  public init(_ base: UInt32, mask: UInt32) { self.base = base & mask; self.mask = mask }
  public init?(_ text: String) {
    let parts = text.split(separator: "/")
    guard parts.count == 2, let bits = UInt32(parts[1]), bits <= 32, let at = address(String(parts[0])) else { return nil }
    self.init(at, mask: bits == 0 ? 0 : ~UInt32(0) << (32 - bits))
  }
  public func has(_ ip: UInt32) -> Bool { ip & mask == base }
}

public func address(_ text: String) -> UInt32? {
  var at = in_addr()
  return inet_pton(AF_INET, text, &at) == 1 ? UInt32(bigEndian: at.s_addr) : nil
}
public func text(_ ip: UInt32) -> String { [24, 16, 8, 0].map { String((ip >> UInt32($0)) & 255) }.joined(separator: ".") }

/// IANA's list of special addresses, all but the few that are public after all, with multicast and what is reserved.
let notPublic: [Network] = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24",
  "192.31.196.0/24", "192.52.193.0/24", "192.88.99.0/24", "192.168.0.0/16", "192.175.48.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/3",
].map { Network($0)! }

/// The networks this Mac is on now, a VPN's too. Read at each connection, since it may have joined another. Null when they can't be read.
public func ownNetworks() -> [Network]? {
  var list: UnsafeMutablePointer<ifaddrs>?
  guard getifaddrs(&list) == 0, let first = list else { return nil }
  defer { freeifaddrs(first) }
  var found: [Network] = []
  for item in sequence(first: first, next: { $0.pointee.ifa_next }) {
    let ip = { (p: UnsafeMutablePointer<sockaddr>) in p.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { UInt32(bigEndian: $0.pointee.sin_addr.s_addr) } }
    guard let at = item.pointee.ifa_addr, at.pointee.sa_family == UInt8(AF_INET) else { continue }
    // Without a mask that can be read, at least its own address.
    let mask = item.pointee.ifa_netmask.map(ip) ?? ~0
    found.append(Network(ip(at), mask: mask))
    // The other end of a line between two, as a VPN's is.
    if item.pointee.ifa_flags & UInt32(IFF_POINTOPOINT) != 0, let other = item.pointee.ifa_dstaddr, other.pointee.sa_family == UInt8(AF_INET) { found.append(Network(ip(other), mask: ~0)) }
  }
  return found
}

/// What a Computer asks for: four bytes of address, then two of port.
func asked(_ six: [UInt8]) -> (ip: UInt32, port: UInt16) {
  (six[0..<4].reduce(UInt32(0)) { $0 << 8 | UInt32($1) }, UInt16(six[4]) << 8 | UInt16(six[5]))
}

/// `refused`: this home's own public addresses.
public func mayReach(_ ip: UInt32, port: UInt16, refused: [UInt32], own: [Network]? = ownNetworks()) -> Bool {
  guard port != 0, !refused.contains(ip), let own else { return false }
  return !(notPublic + own).contains { $0.has(ip) }
}

/// The network card or Wi-Fi that this Mac's own way to the internet uses, whatever VPN is on: a Computer never goes through one.
public func wayOut() -> UInt32? {
  guard let store = SCDynamicStoreCreate(nil, "agenthix-computers" as CFString, nil, nil),
        let global = SCDynamicStoreCopyValue(store, "Setup:/Network/Global/IPv4" as CFString) as? [String: Any],
        let order = global["ServiceOrder"] as? [String] else { return nil }
  for service in order {
    guard let now = SCDynamicStoreCopyValue(store, "State:/Network/Service/\(service)/IPv4" as CFString) as? [String: Any],
          now["Router"] is String, let name = now["InterfaceName"] as? String, name.hasPrefix("en") else { continue }
    let index = if_nametoindex(name)
    if index != 0 { return index }
  }
  return nil
}

/// `through`: the interface it must use; none for this Mac's own loopback.
public func dial(_ ip: UInt32, _ port: UInt16, through: UInt32?) -> Int32? {
  let s = socket(AF_INET, SOCK_STREAM, 0)
  guard s >= 0 else { return nil }
  func set(_ level: Int32, _ option: Int32, _ value: UInt32) -> Bool { var v = value; return setsockopt(s, level, option, &v, 4) == 0 }
  var to = sockaddr_in()
  to.sin_len = UInt8(MemoryLayout<sockaddr_in>.size); to.sin_family = sa_family_t(AF_INET); to.sin_port = port.bigEndian; to.sin_addr.s_addr = ip.bigEndian
  let bound = through.map { set(IPPROTO_IP, IP_BOUND_IF, $0) } ?? true
  guard bound, set(SOL_SOCKET, SO_NOSIGPIPE, 1), set(IPPROTO_TCP, TCP_CONNECTIONTIMEOUT, 15), set(IPPROTO_TCP, TCP_NODELAY, 1), set(SOL_SOCKET, SO_KEEPALIVE, 1),
        withUnsafePointer(to: &to, { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(s, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } }) == 0
  else { close(s); return nil }
  return s
}

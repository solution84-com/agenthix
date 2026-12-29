import Foundation

/// The last of what a Computer printed, of a fixed size however much that is, without what would steer a terminal.
struct Printed {
  static let most = 64 * 1024
  private(set) var last = Data()
  mutating func add(_ d: Data) {
    last.append(contentsOf: d.lazy.filter { $0 == 10 || ($0 >= 32 && $0 < 127) }.suffix(Self.most))
    if last.count > Self.most { last = Data(last.suffix(Self.most)) }
  }
}

/// Lets so many through in each minute.
struct AtMost {
  let each: Int
  private var minute = 0, had = 0
  init(_ each: Int) { self.each = each }
  mutating func more(at now: Date = Date()) -> Bool {
    let m = Int(now.timeIntervalSince1970 / 60)
    if m != minute { minute = m; had = 0 }
    had += 1
    return had <= each
  }
}

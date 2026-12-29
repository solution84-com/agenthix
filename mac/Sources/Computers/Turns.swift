import Foundation

/// The Site drops a line that comes while eight others have not proved themselves yet, and an app's page asks for dozens
/// at once. So only a few are opened at a time and the rest wait, each Computer in its turn: one that opens many can't
/// keep another's out. The Site's asks don't wait here, and the Site has a place left for them.
final class Turns {
  private let lock = NSLock(), most: Int
  private var busy = 0, waiting: [String: [() -> Void]] = [:], order: [String] = []
  init(most: Int = 4) { self.most = most }

  /// `go` is called now or later, and `done` is to be called once for each that was.
  func take(_ who: String, _ go: @escaping () -> Void) {
    let now = lock.withLock {
      if busy < most { busy += 1; return true }
      if waiting[who] == nil { order.append(who) }
      waiting[who, default: []].append(go)
      return false
    }
    if now { go() }
  }
  func done() {
    let next: (() -> Void)? = lock.withLock {
      guard let who = order.first, let go = waiting[who]?.removeFirst() else { busy -= 1; return nil }
      order.removeFirst()
      if waiting[who]!.isEmpty { waiting[who] = nil } else { order.append(who) }
      return go
    }
    next?()
  }
}

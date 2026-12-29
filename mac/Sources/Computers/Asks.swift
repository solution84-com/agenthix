import Foundation
import Network

/// The Site's asks, one JSON object a line, each with its number. It asks "here" every 10 seconds, so a line that is
/// silent for 35 is given up, and another is made.
public final class Asks {
  private let site: Site, computers: Computers, work: DispatchQueue
  /// So that a Site that is away is said once, however often it is tried.
  private var saidAway = false
  private static let longest = 64 * 1024

  public init(_ site: Site, _ computers: Computers, on work: DispatchQueue) { self.site = site; self.computers = computers; self.work = work }

  public func keepAsking() {
    site.open("A") { line in
      guard let line else {
        if !self.saidAway { say("the Site is not reached, or is not the one this was set up with; trying again") }
        self.saidAway = true
        return self.again()
      }
      self.saidAway = false
      say("connected to the Site")
      self.work.async { self.computers.linked(true) }
      self.follow(line) {
        say("the Site is not reached")
        self.work.async { self.computers.linked(false) }
        self.again()
      }
    }
  }
  private func again() { DispatchQueue.global().asyncAfter(deadline: .now() + 2) { self.keepAsking() } }

  private func follow(_ line: NWConnection, _ ended: @escaping () -> Void) {
    var had = Data(), heard = Date(), over = false
    func stop() { if over { return }; over = true; line.cancel(); ended() }
    func take() {
      line.receive(minimumIncompleteLength: 1, maximumLength: Self.longest) { d, _, last, err in
        if let d { had.append(d); heard = Date() }
        while let at = had.firstIndex(of: 10) {
          let one = Data(had[had.startIndex..<at])
          had = Data(had[(at + 1)...])
          guard let ask = try? JSONSerialization.jsonObject(with: one) as? [String: Any], let n = ask["n"] as? Int else { return stop() }
          self.work.async { self.answer(ask, n, on: line) }
        }
        if had.count > Self.longest || last || err != nil { stop() } else { take() }
      }
    }
    func watch() {
      line.queue?.asyncAfter(deadline: .now() + 5) {
        if over { return }
        if Date().timeIntervalSince(heard) > 35 { stop() } else { watch() }
      }
    }
    take()
    watch()
  }

  private func answer(_ ask: [String: Any], _ n: Int, on line: NWConnection) {
    var back: [String: Any] = ["n": n]
    do { back["is"] = try computers.answer(ask) } catch let e as Problem { back["no"] = e.description } catch {
      say("failed: \(error)")
      back["no"] = "It failed on this Mac. The helper's log says why."
    }
    if let what = ask["ask"] as? String, what != "here", what != "list" { say("asked to \(what) \(ask["id"] as? String ?? ""): \(back["is"] ?? back["no"]!)") }
    line.send(content: try! JSONSerialization.data(withJSONObject: back) + Data([10]), completion: .contentProcessed { _ in })
  }
}

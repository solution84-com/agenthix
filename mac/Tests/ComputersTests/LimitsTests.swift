import XCTest
@testable import Computers

final class LimitsTests: XCTestCase {
  private let gb = gigabyte
  private func mac(_ whole: UInt64, docker: UInt64 = 8, pressed: Bool = false) -> Memory { Memory(whole: whole * gigabyte, docker: docker * gigabyte, pressed: pressed) }
  private func disk(free: UInt64, whole: UInt64 = 1000, owed: [UInt64] = []) -> Disk { Disk(whole: whole * gigabyte, free: free * gigabyte, owed: owed.map { $0 * gigabyte }) }

  func testSaysBackWhoseAComputerIs() throws {
    var kept = Kept(of: ["projectId": "p1", "projectName": "Shop", "environment": NSNull()])
    XCTAssertTrue(kept.said["secretHash"] is NSNull)
    kept.secretHash = "h"
    let back = try JSONSerialization.jsonObject(with: JSONSerialization.data(withJSONObject: kept.said)) as! [String: Any]
    XCTAssertEqual(back["projectName"] as? String, "Shop")
    XCTAssertEqual(back["secretHash"] as? String, "h")
    XCTAssertTrue(back["environment"] is NSNull)
    XCTAssertNotNil(ISO8601DateFormatter().date(from: back["startedAt"] as! String))
  }
  func testMemory() {
    XCTAssertEqual(room(4, beside: [], mac(24), disk(free: 400)), "yes")
    XCTAssertEqual(room(4, beside: [4], mac(24), disk(free: 400, owed: [40])), "yes")
    XCTAssertEqual(room(4, beside: [4, 4], mac(24), disk(free: 400, owed: [40, 40])), "full")
    XCTAssertEqual(room(12, beside: [], mac(24), disk(free: 400)), "small")
    XCTAssertEqual(room(4, beside: [], mac(8), disk(free: 400)), "small")
    XCTAssertEqual(room(4, beside: [], mac(24, pressed: true), disk(free: 400)), "full")
  }
  func testNeverMoreThanFour() {
    XCTAssertEqual(room(4, beside: [4, 4, 4], mac(128), disk(free: 900, owed: [0, 0, 0])), "yes")
    XCTAssertEqual(room(4, beside: [4, 4, 4, 4], mac(128), disk(free: 900, owed: [0, 0, 0, 0])), "full")
  }
  func testTheDiskKeepsWhatEachMayStillWrite() {
    XCTAssertEqual(room(4, beside: [], mac(24), disk(free: 50, whole: 100)), "yes")
    XCTAssertEqual(room(4, beside: [], mac(24), disk(free: 49, whole: 100)), "full")
    XCTAssertEqual(room(4, beside: [4], mac(24), disk(free: 89, whole: 100, owed: [40])), "full")
    XCTAssertEqual(room(4, beside: [], mac(24), disk(free: 240)), "full", "a quarter of the disk stays free")
  }
  func testEndsTheOneThatWroteMostWhereThatHelps() {
    XCTAssertEqual(toEnd(free: 9 * gb, wrote: ["a": 2 * gb, "b": 5 * gb]), "b")
    XCTAssertNil(toEnd(free: 10 * gb, wrote: ["a": 5 * gb]))
    XCTAssertNil(toEnd(free: 9 * gb, wrote: ["a": gb / 2]), "something else filled the disk")
    XCTAssertNil(toEnd(free: 9 * gb, wrote: [:]))
  }
  func testOpensAFewLinesAtATimeEachComputerInItsTurn() {
    let turns = Turns(most: 2)
    var went: [String] = []
    for i in 1...4 { turns.take("a") { went.append("a\(i)") } }
    turns.take("b") { went.append("b1") }
    XCTAssertEqual(went, ["a1", "a2"])
    for _ in 0..<3 { turns.done() }
    XCTAssertEqual(went, ["a1", "a2", "a3", "b1", "a4"])
    for _ in 0..<2 { turns.done() }
    for i in 1...3 { turns.take("c") { went.append("c\(i)") } }
    XCTAssertEqual(went.suffix(2), ["c1", "c2"])
  }
  func testWhatMayBeAsked() {
    for good in ["a", "c1", "0a-b", String(repeating: "a", count: 36)] { XCTAssertTrue(isId(good), good) }
    for bad in ["", "-a", "a-", "A", "a/b", "..", "a\n", String(repeating: "a", count: 37)] { XCTAssertFalse(isId(bad), bad) }
    XCTAssertTrue(isTicket("aZ_-9"))
    for bad in ["", "a b", "a\n", "a\"", String(repeating: "a", count: 201)] { XCTAssertFalse(isTicket(bad), bad) }
  }
  func testWhatIsKeptOfWhatItPrints() {
    var p = Printed()
    p.add(Data("one\u{1b}[31m two\r\n".utf8))
    XCTAssertEqual(String(decoding: p.last, as: UTF8.self), "one[31m two\n")
    for _ in 0..<100 { p.add(Data(repeating: 65, count: 5000)) }
    XCTAssertEqual(p.last.count, Printed.most)
  }
  func testSoManyAMinute() {
    var some = AtMost(2)
    let now = Date(timeIntervalSince1970: 600)
    XCTAssertEqual((0..<4).map { _ in some.more(at: now) }, [true, true, false, false])
    XCTAssertTrue(some.more(at: now + 60))
  }
}

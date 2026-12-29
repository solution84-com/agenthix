import XCTest
@testable import Computers

final class WallTests: XCTestCase {
  private let home = [Network("192.168.50.0/24")!, Network("81.2.69.0/24")!]
  private func may(_ a: String, port: UInt16 = 443) -> Bool { mayReach(address(a)!, port: port, refused: [address("90.1.2.3")!], own: home) }

  func testPublicAddressesAreReached() {
    for a in ["1.1.1.1", "140.82.121.4", "9.255.255.255", "11.0.0.0", "100.63.255.255", "100.128.0.0", "172.15.255.255", "172.32.0.0", "192.167.255.255", "192.169.0.0", "223.255.255.255"] { XCTAssertTrue(may(a), a) }
  }
  func testNothingElseIs() {
    for a in ["0.0.0.0", "10.0.0.0", "10.255.255.255", "100.64.0.0", "100.127.255.255", "127.0.0.1", "127.255.255.255", "169.254.169.254", "172.16.0.0", "172.31.255.255", "192.0.0.1", "192.168.0.0", "192.168.65.254", "192.168.255.255", "198.18.0.1", "198.19.255.255", "203.0.113.9", "224.0.0.1", "240.0.0.1", "255.255.255.255"] { XCTAssertFalse(may(a), a) }
  }
  func testNeitherIsANetworkThisMacIsOn() {
    XCTAssertFalse(may("81.2.69.142"))
    XCTAssertTrue(may("81.2.70.1"))
  }
  func testNorIsThisHomesOwnPublicAddress() {
    XCTAssertFalse(may("90.1.2.3"))
    XCTAssertTrue(may("90.1.2.4"))
  }
  func testReadsWhatAComputerAsksFor() {
    let (ip, port) = asked([140, 82, 121, 4, 1, 187])
    XCTAssertEqual(text(ip), "140.82.121.4")
    XCTAssertEqual(port, 443)
  }
  func testReadsTheAddressInADnsAnswer() {
    let question: [UInt8] = [0, 7, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 97, 0, 0, 1, 0, 1]
    var answer = question
    answer[2] = 0x81; answer[7] = 1
    answer += [0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 0, 0, 4, 90, 1, 2, 3]
    XCTAssertEqual(addressIn(answer, to: question), address("90.1.2.3"))
    XCTAssertNil(addressIn(question, to: question))
    XCTAssertNil(addressIn(Array(answer.dropLast()), to: question))
    XCTAssertNil(addressIn([], to: question))
  }
  func testNothingWhereItsNetworksCannotBeRead() {
    XCTAssertFalse(mayReach(address("1.1.1.1")!, port: 443, refused: [], own: nil))
    XCTAssertFalse(may("1.1.1.1", port: 0))
  }
  func testItsOwnAddressesAreAmongItsNetworks() throws {
    let own = try XCTUnwrap(ownNetworks())
    XCTAssertTrue(own.contains { $0.has(address("127.0.0.1")!) })
  }

  /// The profile by macOS's own program for it, with leave to start what tries it.
  private func tried(_ folder: String, _ command: [String]) throws -> Int32 {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/bin/sandbox-exec")
    p.arguments = ["-p", sandboxProfile(folder) + "\n(allow process-exec*)\n(allow file-read* (subpath \"/bin\"))"] + command
    p.standardOutput = FileHandle.nullDevice
    p.standardError = FileHandle.nullDevice
    try p.run()
    p.waitUntilExit()
    return p.terminationStatus
  }
  func testTheSandboxOpensItsOwnFolderAlone() throws {
    let base = String(cString: realpath(NSTemporaryDirectory(), nil)) + "/wall-\(UUID().uuidString)"
    for f in ["mine", "other"] {
      try FileManager.default.createDirectory(atPath: "\(base)/\(f)", withIntermediateDirectories: true)
      try Data("x".utf8).write(to: URL(fileURLWithPath: "\(base)/\(f)/file"))
    }
    defer { try? FileManager.default.removeItem(atPath: base) }
    XCTAssertEqual(try tried("\(base)/mine", ["/bin/cat", "\(base)/mine/file"]), 0)
    XCTAssertEqual(try tried("\(base)/mine", ["/bin/cp", "\(base)/mine/file", "\(base)/mine/again"]), 0)
    XCTAssertNotEqual(try tried("\(base)/mine", ["/bin/cat", "\(base)/other/file"]), 0)
    XCTAssertNotEqual(try tried("\(base)/mine", ["/bin/cp", "\(base)/mine/file", "\(base)/other/again"]), 0)
    XCTAssertEqual(try tried("\(base)/mine", ["/bin/ls", "\(base)/mine"]), 0)
    XCTAssertNotEqual(try tried("\(base)/mine", ["/bin/ls", NSHomeDirectory()]), 0)
  }
}

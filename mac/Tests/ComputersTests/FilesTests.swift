import XCTest
@testable import Computers

final class FilesTests: XCTestCase {
  private var base = ""
  override func setUpWithError() throws {
    base = NSTemporaryDirectory() + "files-\(UUID().uuidString)"
    try FileManager.default.createDirectory(atPath: base, withIntermediateDirectories: true)
  }
  override func tearDown() { try? FileManager.default.removeItem(atPath: base) }
  private func at(_ name: String) -> URL { URL(fileURLWithPath: "\(base)/\(name)") }

  /// A disk of `size` bytes in clusters of 64 KB, of which the second alone holds something.
  private func qcow2(size: UInt64) -> Data {
    let cluster = 65536
    func n(_ v: UInt64, _ bytes: Int) -> Data { Data((0..<bytes).reversed().map { UInt8(truncatingIfNeeded: v >> UInt64($0 * 8)) }) }
    var all = Data()
    let head: [(UInt64, Int)] = [(0x5146_49fb, 4), (2, 4), (0, 8), (0, 4), (16, 4), (size, 8), (0, 4), (100, 4), (UInt64(cluster), 8)]
    for (value, bytes) in head { all.append(n(value, bytes)) }
    all.append(Data(count: cluster - all.count))
    all.append(n(UInt64(2 * cluster), 8))
    all.append(Data(count: 2 * cluster - all.count))
    all.append(n(0, 8))
    all.append(n(UInt64(3 * cluster), 8))
    all.append(Data(count: 3 * cluster - all.count))
    all.append(Data(repeating: 7, count: cluster))
    return all
  }
  func testADiskIsUnpacked() throws {
    try qcow2(size: 1 << 20).write(to: at("a"))
    try unpackDisk(from: at("a"), to: at("raw"))
    let raw = try Data(contentsOf: at("raw"))
    XCTAssertEqual(raw.count, 1 << 20)
    XCTAssertEqual(raw.firstIndex(of: 7), 65536)
    XCTAssertEqual(raw.lastIndex(of: 7), 2 * 65536 - 1)
  }
  func testOneThatIsTooLargeOrEndsEarlyLeavesNothing() throws {
    try qcow2(size: mostDisk + 65536).write(to: at("large"))
    try qcow2(size: 1 << 20).dropLast(100).write(to: at("short"))
    try Data("not a disk".utf8).write(to: at("none"))
    for name in ["large", "short", "none"] { XCTAssertThrowsError(try unpackDisk(from: at(name), to: at("raw")), name) }
    XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: base).sorted(), ["large", "none", "short"])
  }

  func testASettingsFileOthersMayReadIsRefused() throws {
    try Data("x".utf8).write(to: at("s"))
    chmod(at("s").path, 0o644)
    XCTAssertThrowsError(try ownFile(at("s").path))
    chmod(at("s").path, 0o600)
    XCTAssertEqual(try ownFile(at("s").path), Data("x".utf8))
    symlink(at("s").path, at("link").path)
    XCTAssertThrowsError(try ownFile(at("link").path))
  }

  func testOnlyACertificateIsTakenForOne() throws {
    let make = Process()
    make.executableURL = URL(fileURLWithPath: "/usr/bin/openssl")
    make.arguments = ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=test", "-keyout", at("key").path, "-out", at("cert").path]
    make.standardError = FileHandle.nullDevice
    try make.run()
    make.waitUntilExit()
    XCTAssertGreaterThan(try certificate(Data(contentsOf: at("cert"))).count, 200)
    XCTAssertThrowsError(try certificate(Data(contentsOf: at("key"))))
    XCTAssertThrowsError(try certificate(Data("-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n".utf8)))
  }

  func testWhatAnEarlierHelperLeftEndsFirstAndGoes() throws {
    let its = "\(base)/\(folderPrefix)one"
    try FileManager.default.createDirectory(atPath: its, withIntermediateDirectories: true)
    try Data().write(to: at("kept"))
    let left = Process(), said = Pipe()
    left.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
    left.arguments = ["-c", "import fcntl,sys,time\nf=open(sys.argv[1],'w'); fcntl.lockf(f,fcntl.LOCK_EX); print('held',flush=True); time.sleep(60)", "\(its)/\(lockName)"]
    left.standardOutput = said
    try left.run()
    _ = said.fileHandleForReading.availableData
    XCTAssertEqual(holder(of: "\(its)/\(lockName)"), left.processIdentifier)
    XCTAssertNil(lockFile("\(its)/\(lockName)"))
    try clearLeftovers(in: base, waiting: 1)
    left.waitUntilExit()
    XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: base), ["kept"])
  }

  func testAnOpenLineIsHandedOver() throws {
    let (a, b) = try XCTUnwrap(pair()), (x, y) = try XCTUnwrap(pair())
    XCTAssertTrue(hand(x, over: a))
    let got = try XCTUnwrap(taken(from: b))
    XCTAssertTrue(writeAll(got, Data("hello".utf8)))
    var buffer = [UInt8](repeating: 0, count: 5)
    XCTAssertEqual(read(y, &buffer, 5), 5)
    close(a)
    XCTAssertNil(taken(from: b))
    for fd in [b, x, y, got] { close(fd) }
  }
}

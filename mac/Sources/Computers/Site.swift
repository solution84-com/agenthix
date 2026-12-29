// The one way to the Site: TLS to its published port, whose certificate is the one given, each line proved by HMAC over
// that session's own exported key. After the proof comes what the line is for: "A", the Site's asks, or "D", its door.
import CryptoKit
import Foundation
import Network

public final class Site {
  let port: NWEndpoint.Port, pinned: Data, secret: SymmetricKey
  private let turns = Turns()
  public init(port: UInt16, pinned: Data, secret: Data) { self.port = NWEndpoint.Port(rawValue: port)!; self.pinned = pinned; self.secret = SymmetricKey(data: secret) }

  /// `then` is called once, on the line's own queue: with the line when the Site let it in, else with nil.
  func open(_ kind: String, _ then: @escaping (NWConnection?) -> Void) {
    let q = DispatchQueue(label: "line"), tls = NWProtocolTLS.Options(), pinned = self.pinned, secret = self.secret
    sec_protocol_options_set_min_tls_protocol_version(tls.securityProtocolOptions, .TLSv13)
    sec_protocol_options_set_verify_block(tls.securityProtocolOptions, { _, trust, done in
      let chain = SecTrustCopyCertificateChain(sec_trust_copy_ref(trust).takeRetainedValue()) as? [SecCertificate]
      done(chain?.count == 1 && SecCertificateCopyData(chain![0]) as Data == pinned)
    }, q)
    let c = NWConnection(host: "127.0.0.1", port: port, using: NWParameters(tls: tls))
    var said = false
    func end(_ line: NWConnection?) { if said { return }; said = true; if line == nil { c.cancel() }; then(line) }
    c.stateUpdateHandler = { state in
      switch state {
      case .ready:
        let label = "EXPORTER-agenthix-computers"
        guard let m = (c.metadata(definition: NWProtocolTLS.definition) as? NWProtocolTLS.Metadata)?.securityProtocolMetadata,
              let key = sec_protocol_metadata_create_secret(m, label.utf8.count, label, 32) else { return end(nil) }
        let proof = Data(HMAC<SHA256>.authenticationCode(for: Data(key as DispatchData), using: secret))
        c.send(content: proof + Data(kind.utf8), completion: .contentProcessed { _ in })
        c.receive(minimumIncompleteLength: 1, maximumLength: 1) { d, _, _, _ in end(d == Data("W".utf8) ? c : nil) }
      case .waiting, .failed, .cancelled: end(nil)
      default: break
      }
    }
    c.start(queue: q)
    q.asyncAfter(deadline: .now() + 10) { end(nil) }
  }

  /// Hands one of `who`'s lines, `fd`, on to the Site's door.
  func door(_ fd: Int32, of who: String, _ over: @escaping () -> Void) {
    turns.take(who) { self.doorNow(fd, over) }
  }
  private func doorNow(_ fd: Int32, _ over: @escaping () -> Void) {
    open("D") { [turns] line in
      turns.done()
      guard let line else { close(fd); return over() }
      let both = DispatchGroup(); both.enter(); both.enter()
      func take() {
        line.receive(minimumIncompleteLength: 1, maximumLength: 256 * 1024) { d, _, last, err in
          if let d, !d.isEmpty, !writeAll(fd, d) { line.cancel(); shutdown(fd, SHUT_RDWR); both.leave(); return }
          if last || err != nil { shutdown(fd, SHUT_WR); both.leave(); return }
          take()
        }
      }
      take()
      Thread {
        var buf = [UInt8](repeating: 0, count: 256 * 1024)
        let sent = DispatchSemaphore(value: 0)
        while true {
          let n = read(fd, &buf, buf.count)
          if n <= 0 { break }
          var failed = false
          line.send(content: Data(buf[0..<n]), completion: .contentProcessed { failed = $0 != nil; sent.signal() })
          sent.wait()
          if failed { break }
        }
        line.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in })
        both.leave()
      }.start()
      both.notify(queue: .global()) { line.cancel(); close(fd); over() }
    }
  }
}

func writeAll(_ fd: Int32, _ d: Data) -> Bool {
  d.withUnsafeBytes { p in
    var at = 0
    while at < p.count { let n = write(fd, p.baseAddress! + at, p.count - at); if n <= 0 { return false }; at += n }
    return true
  }
}

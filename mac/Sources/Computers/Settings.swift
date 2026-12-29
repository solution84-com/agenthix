import Foundation

/// Written by whatever set the helper up. It can lower what Computers may take of this Mac, and never raise it (Room.swift).
public struct Settings: Decodable {
  /// Where the Site answers, on this Mac.
  let port: UInt16
  let cert: String, secret: String, disk: String, kernel: String
  /// Each Computer has a folder in it, which goes with it.
  let folder: String
  /// What Docker may take of the Mac's memory, as its user set it.
  let dockerGb: Int
  /// The home's own public addresses: a router may lead one back in.
  let refused: [String]

  public static func read(_ path: String) throws -> Settings {
    let its = try JSONDecoder().decode(Settings.self, from: ownFile(path))
    guard its.port > 0, its.dockerGb >= 0, its.refused.allSatisfy({ address($0) != nil }) else { throw Problem("The settings are not as they should be.") }
    return its
  }
  public func site() throws -> Site { try Site(port: port, pinned: certificate(ownFile(cert)), secret: ownFile(secret)) }
}

/// The certificate itself, of a file that holds one as text.
func certificate(_ file: Data) throws -> Data {
  let lines = String(decoding: file, as: UTF8.self).split(separator: "\n")
  guard lines.first == "-----BEGIN CERTIFICATE-----", lines.last == "-----END CERTIFICATE-----",
        let its = Data(base64Encoded: lines.dropFirst().dropLast().joined()), SecCertificateCreateWithData(nil, its as CFData) != nil else {
    throw Problem("The Site's certificate is not as it should be.")
  }
  return its
}

/// What a file holds that is this user's, that no one else may open, and that is no link to another.
func ownFile(_ path: String) throws -> Data {
  let fd = open(path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC)
  guard fd >= 0 else { throw Problem("A file of the settings can't be opened.") }
  let file = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
  var its = stat()
  guard fstat(fd, &its) == 0, its.st_mode & S_IFMT == S_IFREG, its.st_uid == getuid(), its.st_mode & 0o077 == 0 else {
    throw Problem("A file of the settings can be read by others, or isn't this user's.")
  }
  return try file.readToEnd() ?? Data()
}
